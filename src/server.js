import { createServer } from 'node:http'

export function createAPI({ routes, token, read, ttl = 60000 }) {
  const cache = new Map()
  let active
  return createServer(async (req, res) => {
    function send(code, body) {
      res.writeHead(code, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      })
      res.end(JSON.stringify(body) + '\n')
    }
    if (
      req.headers.host !== '127.0.0.1:' + req.socket.localPort ||
      req.headers.origin
    ) {
      return send(403, { error: 'Local server clients only' })
    }
    if (req.headers.authorization !== 'Bearer ' + token)
      return send(401, { error: 'Bearer token required' })
    if (req.method !== 'GET') return send(405, { error: 'GET only' })
    if (req.url === '/v1') return send(200, { routes: [...routes.keys()] })
    const name = /^\/v1\/([a-z0-9-]+)$/.exec(req.url)?.[1]
    if (!routes.has(name)) return send(404, { error: 'Unknown endpoint' })
    const entry = cache.get(name)
    if (entry?.expires > Date.now()) return send(entry.status, entry.body)
    if (active && active.name !== name)
      return send(429, { error: 'Agent busy. Try again later.' })
    if (!active) {
      const job = Promise.resolve()
        .then(() => read(routes.get(name)))
        .then(
          (body) => ({ status: 200, body }),
          () => ({
            status: 502,
            body: {
              error: 'Cannot read page. Check access, sign-in and selectors.',
            },
          }),
        )
        .then((result) => {
          cache.set(name, { ...result, expires: Date.now() + ttl })
          active = undefined
          return result
        })
      active = { name, job }
    }
    const { status, body } = await active.job
    send(status, body)
  })
}
