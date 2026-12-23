// A tiny Docker Engine API client over the unix socket: no SDK, just node:http.
import http from 'node:http'

/**
 * Where the Docker Engine listens: DOCKER_SOCKET, else DOCKER_HOST (unix:// or npipe://), else the
 * platform default (Docker Desktop's named pipe on Windows, /var/run/docker.sock elsewhere).
 */
export function resolveSocket(env = process.env, platform = process.platform) {
  if (env.DOCKER_SOCKET) return env.DOCKER_SOCKET
  const host = env.DOCKER_HOST
  if (host?.startsWith('unix://')) return host.slice(7)
  // npipe:////./pipe/docker_engine -> \\.\pipe\docker_engine
  if (host?.startsWith('npipe://')) return host.slice(8).replace(/\//g, '\\')
  return platform === 'win32' ? '\\\\.\\pipe\\docker_engine' : '/var/run/docker.sock'
}
export const socketPath = resolveSocket()

export class DockerError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function queryString(query) {
  if (!query) return ''
  const pairs = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : String(v)])
  return pairs.length ? '?' + new URLSearchParams(pairs) : ''
}

async function readText(res) {
  const chunks = []
  for await (const c of res) chunks.push(c)
  return Buffer.concat(chunks).toString('utf8')
}

/** Sends a request and resolves with the raw response once headers arrive; throws DockerError on 4xx/5xx. */
export function stream(method, path, { query, body, signal } = {}) {
  return new Promise((resolve, reject) => {
    const headers = body !== undefined ? { 'Content-Type': 'application/json' } : {}
    const req = http.request({ socketPath, method, path: path + queryString(query), headers, signal }, async (res) => {
      if (res.statusCode >= 400) {
        const text = await readText(res).catch(() => '')
        let message = text.trim()
        try { message = JSON.parse(text).message } catch { /* plain text */ }
        reject(new DockerError(res.statusCode, message || `Docker returned ${res.statusCode}`))
      } else resolve(res)
    })
    req.on('error', (err) => reject(err.code === 'ENOENT' || err.code === 'EACCES'
      ? new DockerError(503, `Cannot reach Docker at ${socketPath} (${err.code})`)
      : err))
    if (body !== undefined) req.write(JSON.stringify(body))
    req.end()
  })
}

/** Request + parse JSON (or text) body. */
export async function call(method, path, opts) {
  const res = await stream(method, path, opts)
  const text = await readText(res)
  if (!text) return null
  return res.headers['content-type']?.includes('json') ? JSON.parse(text) : text
}

/**
 * Docker multiplexes stdout/stderr of non-TTY containers into frames:
 * [stream(1) 0 0 0 size(4, big endian)] payload. Returns a chunk handler.
 */
export function demuxer(onFrame) {
  let buf = Buffer.alloc(0)
  return (chunk) => {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk
    while (buf.length >= 8) {
      const size = buf.readUInt32BE(4)
      if (buf.length < 8 + size) break
      onFrame(buf[0] === 2 ? 'stderr' : 'stdout', buf.subarray(8, 8 + size).toString('utf8'))
      buf = buf.subarray(8 + size)
    }
  }
}

/** Splits a newline-delimited JSON stream (pull progress, events) into objects. */
export function ndjson(onObject) {
  let rest = ''
  return (chunk) => {
    const lines = (rest + chunk.toString('utf8')).split('\n')
    rest = lines.pop()
    for (const line of lines) {
      if (!line.trim()) continue
      try { onObject(JSON.parse(line)) } catch { /* skip partial garbage */ }
    }
  }
}

/** One stats sample (stream=false) reduced to the numbers the UI shows. */
export function summarizeStats(s) {
  const cpuDelta = (s.cpu_stats?.cpu_usage?.total_usage ?? 0) - (s.precpu_stats?.cpu_usage?.total_usage ?? 0)
  const sysDelta = (s.cpu_stats?.system_cpu_usage ?? 0) - (s.precpu_stats?.system_cpu_usage ?? 0)
  const cpus = s.cpu_stats?.online_cpus || s.cpu_stats?.cpu_usage?.percpu_usage?.length || 1
  const cache = s.memory_stats?.stats?.inactive_file ?? s.memory_stats?.stats?.cache ?? 0
  const memUsed = Math.max(0, (s.memory_stats?.usage ?? 0) - cache)
  let rx = 0, tx = 0
  for (const n of Object.values(s.networks ?? {})) { rx += n.rx_bytes; tx += n.tx_bytes }
  let read = 0, write = 0
  for (const e of s.blkio_stats?.io_service_bytes_recursive ?? []) {
    if (e.op?.toLowerCase() === 'read') read += e.value
    if (e.op?.toLowerCase() === 'write') write += e.value
  }
  return {
    cpuPercent: sysDelta > 0 && cpuDelta > 0 ? (cpuDelta / sysDelta) * cpus * 100 : 0,
    memUsed,
    memLimit: s.memory_stats?.limit ?? 0,
    netRx: rx, netTx: tx,
    blockRead: read, blockWrite: write,
    pids: s.pids_stats?.current ?? 0,
  }
}

/** "registry:5000/app:1.2" -> { fromImage: "registry:5000/app", tag: "1.2" }; defaults to latest. */
export function parseImageRef(ref) {
  const at = ref.indexOf('@')
  if (at > 0) return { fromImage: ref.slice(0, at), tag: ref.slice(at + 1) }
  const colon = ref.lastIndexOf(':')
  if (colon > ref.lastIndexOf('/')) return { fromImage: ref.slice(0, colon), tag: ref.slice(colon + 1) }
  return { fromImage: ref, tag: 'latest' }
}
