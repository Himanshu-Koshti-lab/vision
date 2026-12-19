import express from 'express'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { socketPath } from './docker.js'
import { localOnly } from './guard.js'
import { api } from './routes.js'

const PORT = Number(process.env.PORT ?? 8100)
// Loopback only by default: anyone who can reach this API controls Docker.
const HOST = process.env.VISION_BIND ?? '127.0.0.1'
const extraHosts = (process.env.VISION_ALLOWED_HOSTS ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const publicDir = process.env.VISION_PUBLIC_DIR ?? join(dirname(fileURLToPath(import.meta.url)), '../../frontend/dist')

const app = express()
app.disable('x-powered-by')
app.use(localOnly({ port: PORT, extraHosts }))
app.use(express.json({ limit: '100kb' }))
app.get('/api/health', (_req, res) => res.json({ ok: true }))
app.use('/api', api())
app.use('/api', (_req, res) => res.status(404).json({ message: 'Not found' }))

if (existsSync(publicDir)) {
  app.use(express.static(publicDir))
  app.get('/{*path}', (_req, res) => res.sendFile(join(publicDir, 'index.html')))
}

// Express 5 forwards rejected promises here.
app.use((err, _req, res, _next) => {
  const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500
  if (status >= 500) console.error(err)
  if (res.headersSent) return res.end()
  res.status(status).json({ message: err.message ?? 'Internal error' })
})

app.listen(PORT, HOST, () => console.log(`Vision on http://localhost:${PORT} (docker: ${socketPath})`))
