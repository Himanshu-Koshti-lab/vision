import assert from 'node:assert/strict'
import { test } from 'node:test'
import { demuxer, ndjson, parseImageRef, resolveSocket, summarizeStats } from '../src/docker.js'
import { localOnly } from '../src/guard.js'

const frame = (stream, text) => {
  const body = Buffer.from(text)
  const head = Buffer.alloc(8)
  head[0] = stream
  head.writeUInt32BE(body.length, 4)
  return Buffer.concat([head, body])
}

test('demuxer splits frames, even across chunk boundaries', () => {
  const out = []
  const feed = demuxer((s, t) => out.push([s, t]))
  const all = Buffer.concat([frame(1, 'hello\n'), frame(2, 'oops\n')])
  feed(all.subarray(0, 5)); feed(all.subarray(5, 17)); feed(all.subarray(17))
  assert.deepEqual(out, [['stdout', 'hello\n'], ['stderr', 'oops\n']])
})

test('ndjson handles split lines', () => {
  const out = []
  const feed = ndjson((o) => out.push(o))
  feed(Buffer.from('{"a":1}\n{"b"')); feed(Buffer.from(':2}\n'))
  assert.deepEqual(out, [{ a: 1 }, { b: 2 }])
})

test('parseImageRef', () => {
  assert.deepEqual(parseImageRef('nginx'), { fromImage: 'nginx', tag: 'latest' })
  assert.deepEqual(parseImageRef('nginx:1.27'), { fromImage: 'nginx', tag: '1.27' })
  assert.deepEqual(parseImageRef('localhost:5000/app'), { fromImage: 'localhost:5000/app', tag: 'latest' })
  assert.deepEqual(parseImageRef('localhost:5000/app:2'), { fromImage: 'localhost:5000/app', tag: '2' })
  assert.deepEqual(parseImageRef('redis@sha256:abc'), { fromImage: 'redis', tag: 'sha256:abc' })
})

test('summarizeStats computes cpu% and memory without cache', () => {
  const s = summarizeStats({
    cpu_stats: { cpu_usage: { total_usage: 300 }, system_cpu_usage: 2000, online_cpus: 4 },
    precpu_stats: { cpu_usage: { total_usage: 100 }, system_cpu_usage: 1000 },
    memory_stats: { usage: 1000, limit: 4000, stats: { inactive_file: 200 } },
    networks: { eth0: { rx_bytes: 5, tx_bytes: 7 } },
  })
  assert.equal(s.cpuPercent, 80)
  assert.equal(s.memUsed, 800)
  assert.equal(s.netRx, 5)
})

function run(mw, req) {
  let status = 200
  let nexted = false
  const res = { status(c) { status = c; return this }, json() { return this } }
  mw({ method: 'GET', headers: {}, get(h) { return this.headers[h.toLowerCase()] }, ...req }, res, () => { nexted = true })
  return nexted ? 'next' : status
}

test('guard: only local hosts, same origin, header on writes', () => {
  const mw = localOnly({ port: 8100 })
  assert.equal(run(mw, { headers: { host: 'localhost:8100' } }), 'next')
  assert.equal(run(mw, { headers: { host: 'evil.com:8100' } }), 403)
  assert.equal(run(mw, { headers: { host: 'localhost:8100', origin: 'http://evil.com' } }), 403)
  assert.equal(run(mw, { method: 'POST', headers: { host: 'localhost:8100' } }), 403)
  assert.equal(run(mw, { method: 'POST', headers: { host: 'localhost:8100', 'x-vision': '1' } }), 'next')
})

test('resolveSocket: env overrides, then platform default', () => {
  assert.equal(resolveSocket({ DOCKER_SOCKET: '/tmp/d.sock', DOCKER_HOST: 'unix:///x' }, 'linux'), '/tmp/d.sock')
  assert.equal(resolveSocket({ DOCKER_HOST: 'unix:///run/user/1000/podman/podman.sock' }, 'linux'), '/run/user/1000/podman/podman.sock')
  assert.equal(resolveSocket({ DOCKER_HOST: 'npipe:////./pipe/docker_engine' }, 'win32'), '\\\\.\\pipe\\docker_engine')
  assert.equal(resolveSocket({}, 'win32'), '\\\\.\\pipe\\docker_engine')
  assert.equal(resolveSocket({}, 'linux'), '/var/run/docker.sock')
})
