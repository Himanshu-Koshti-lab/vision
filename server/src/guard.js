// The Docker socket is root on this machine, so the API is locked to the local browser:
// - Host must be localhost/127.0.0.1/[::1] (blocks DNS rebinding),
// - a cross-site Origin is refused,
// - every state-changing request carries X-Vision: 1 (a custom header forces a CORS preflight we never answer).
export function localOnly({ port, extraHosts = [] }) {
  const hosts = new Set(['localhost', '127.0.0.1', '[::1]'].map((h) => `${h}:${port}`).concat(extraHosts))
  const origins = new Set([...hosts].map((h) => `http://${h}`))
  return (req, res, next) => {
    if (!hosts.has(req.headers.host ?? '')) return res.status(403).json({ message: 'Host not allowed' })
    const origin = req.headers.origin
    if (origin && !origins.has(origin)) return res.status(403).json({ message: 'Origin not allowed' })
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('X-Vision') !== '1') {
      return res.status(403).json({ message: 'Missing X-Vision header' })
    }
    next()
  }
}
