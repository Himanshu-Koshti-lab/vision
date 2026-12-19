import { Router } from 'express'
import { call, demuxer, ndjson, parseImageRef, stream, summarizeStats } from './docker.js'

const ACTIONS = new Set(['start', 'stop', 'restart', 'pause', 'unpause', 'kill'])
const BUILTIN_NETWORKS = new Set(['bridge', 'host', 'none'])
const enc = encodeURIComponent

function sse(res) {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' })
  res.flushHeaders()
  const ping = setInterval(() => res.write(': ping\n\n'), 15000)
  res.on('close', () => clearInterval(ping))
  return (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
}

/** Pulls an image, calling onProgress for each status line; rejects if the stream reports an error. */
async function pull(ref, onProgress = () => {}, signal) {
  const res = await stream('POST', '/images/create', { query: parseImageRef(ref), signal })
  await new Promise((resolve, reject) => {
    let failed = null
    res.on('data', ndjson((o) => { if (o.error) failed = o.error; onProgress(o) }))
    res.on('end', () => (failed ? reject(new Error(failed)) : resolve()))
    res.on('error', reject)
  })
}

export function api() {
  const r = Router()

  // ---- system ----
  r.get('/system', async (_req, res) => {
    const [info, version] = await Promise.all([call('GET', '/info'), call('GET', '/version')])
    res.json({
      name: info.Name, os: info.OperatingSystem, kernel: info.KernelVersion, arch: info.Architecture,
      cpus: info.NCPU, memTotal: info.MemTotal, version: version.Version, apiVersion: version.ApiVersion,
      containers: info.Containers, running: info.ContainersRunning, paused: info.ContainersPaused,
      stopped: info.ContainersStopped, images: info.Images, storageDriver: info.Driver, rootDir: info.DockerRootDir,
    })
  })
  r.get('/system/df', async (_req, res) => res.json(await call('GET', '/system/df')))

  // Live change feed: the UI refreshes its lists when something happens.
  r.get('/events', async (req, res) => {
    const ac = new AbortController()
    req.on('close', () => ac.abort())
    const docker = await stream('GET', '/events', {
      query: { filters: { type: ['container', 'image', 'volume', 'network'] } }, signal: ac.signal,
    })
    const send = sse(res)
    send('ready', {})
    docker.on('data', ndjson((e) => send('change', { type: e.Type, action: e.Action, id: e.Actor?.ID, name: e.Actor?.Attributes?.name })))
    docker.on('error', () => res.end())
    docker.on('end', () => res.end())
  })

  // ---- containers ----
  r.get('/containers', async (_req, res) => res.json(await call('GET', '/containers/json', { query: { all: true } })))
  r.get('/containers/:id', async (req, res) => res.json(await call('GET', `/containers/${enc(req.params.id)}/json`)))
  r.get('/containers/:id/stats', async (req, res) => {
    res.json(summarizeStats(await call('GET', `/containers/${enc(req.params.id)}/stats`, { query: { stream: false } })))
  })
  r.get('/containers/:id/top', async (req, res) => res.json(await call('GET', `/containers/${enc(req.params.id)}/top`)))
  r.post('/containers/:id/:action', async (req, res) => {
    const { id, action } = req.params
    if (!ACTIONS.has(action)) return res.status(404).json({ message: `Unknown action ${action}` })
    await call('POST', `/containers/${enc(id)}/${action}`)
    res.status(204).end()
  })
  r.delete('/containers/:id', async (req, res) => {
    await call('DELETE', `/containers/${enc(req.params.id)}`, { query: { force: req.query.force === '1', v: req.query.volumes === '1' } })
    res.status(204).end()
  })

  r.get('/containers/:id/logs', async (req, res) => {
    const id = enc(req.params.id)
    const ac = new AbortController()
    req.on('close', () => ac.abort())
    const { Config } = await call('GET', `/containers/${id}/json`)
    const tail = Math.min(Number(req.query.tail) || 500, 10000)
    const docker = await stream('GET', `/containers/${id}/logs`, {
      query: { stdout: true, stderr: true, follow: true, timestamps: req.query.timestamps === '1', tail }, signal: ac.signal,
    })
    const send = sse(res)
    const onFrame = (s, text) => send('log', { s, text })
    docker.on('data', Config.Tty ? (c) => onFrame('stdout', c.toString('utf8')) : demuxer(onFrame))
    docker.on('end', () => { send('end', {}); res.end() })
    docker.on('error', () => res.end())
  })

  // Create + start, pulling the image first if it isn't local. Body: { image, name?, ports?: [{host, container, proto}], env?: ["K=V"], cmd? }
  r.post('/containers', async (req, res) => {
    const { image, name, ports = [], env = [], cmd } = req.body ?? {}
    if (!image || typeof image !== 'string') return res.status(400).json({ message: 'image is required' })
    const ExposedPorts = {}, PortBindings = {}
    for (const p of ports) {
      if (!p?.container) continue
      const key = `${Number(p.container)}/${p.proto === 'udp' ? 'udp' : 'tcp'}`
      ExposedPorts[key] = {}
      PortBindings[key] = [{ HostIp: '127.0.0.1', HostPort: p.host ? String(Number(p.host)) : '' }]
    }
    const spec = {
      Image: image, Env: env.filter((e) => typeof e === 'string' && e.includes('=')),
      ...(cmd ? { Cmd: ['sh', '-c', String(cmd)] } : {}),
      ExposedPorts, HostConfig: { PortBindings },
    }
    const create = () => call('POST', '/containers/create', { query: { name: name || undefined }, body: spec })
    let created
    try {
      created = await create()
    } catch (err) {
      if (err.status !== 404) throw err
      await pull(image)
      created = await create()
    }
    await call('POST', `/containers/${created.Id}/start`)
    res.status(201).json({ id: created.Id, warnings: created.Warnings })
  })

  // ---- images ----
  r.get('/images', async (_req, res) => res.json(await call('GET', '/images/json')))
  r.get('/images/:id', async (req, res) => res.json(await call('GET', `/images/${enc(req.params.id)}/json`)))
  r.delete('/images/:id', async (req, res) => {
    res.json(await call('DELETE', `/images/${enc(req.params.id)}`, { query: { force: req.query.force === '1' } }))
  })
  r.post('/images/prune', async (_req, res) => res.json(await call('POST', '/images/prune', { query: { filters: { dangling: ['true'] } } })))
  // Streams pull progress back as NDJSON so the UI can show it.
  r.post('/images/pull', async (req, res) => {
    const ref = req.body?.image
    if (!ref || typeof ref !== 'string') return res.status(400).json({ message: 'image is required' })
    const ac = new AbortController()
    res.on('close', () => ac.abort())
    res.set('Content-Type', 'application/x-ndjson')
    try {
      await pull(ref, (o) => res.write(JSON.stringify({ status: o.status, id: o.id, progress: o.progress, error: o.error }) + '\n'), ac.signal)
      res.end(JSON.stringify({ status: 'done' }) + '\n')
    } catch (err) {
      if (!res.headersSent) throw err
      res.end(JSON.stringify({ error: err.message }) + '\n')
    }
  })

  // ---- volumes ----
  r.get('/volumes', async (_req, res) => res.json((await call('GET', '/volumes')).Volumes ?? []))
  r.delete('/volumes/:name', async (req, res) => {
    await call('DELETE', `/volumes/${enc(req.params.name)}`, { query: { force: req.query.force === '1' } })
    res.status(204).end()
  })
  r.post('/volumes/prune', async (_req, res) => res.json(await call('POST', '/volumes/prune')))

  // ---- networks ----
  r.get('/networks', async (_req, res) => res.json(await call('GET', '/networks')))
  r.delete('/networks/:id', async (req, res) => {
    const net = await call('GET', `/networks/${enc(req.params.id)}`)
    if (BUILTIN_NETWORKS.has(net.Name)) return res.status(400).json({ message: `${net.Name} is a built-in network` })
    await call('DELETE', `/networks/${enc(req.params.id)}`)
    res.status(204).end()
  })

  return r
}
