// Production server: the built site (dist/) plus the same /api endpoints as `npm run dev`.
// Build with `npm run build:all`, run with `npm start`. Configure it with environment
// variables on the host (see .env.example); .env.local is only read by Vite in development.
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer, type ServerResponse } from 'node:http'
import path from 'node:path'
import { createApiMiddleware } from './ai'

const DIST = path.resolve(process.cwd(), 'dist')
const PORT = Number(process.env.PORT) || 3000

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
}

async function serveFile(res: ServerResponse, file: string, method: string) {
  const info = await stat(file).catch(() => null)
  if (!info?.isFile()) return false
  res.statusCode = 200
  res.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream')
  res.setHeader('Content-Length', info.size)
  // Hashed bundles never change; the page itself must always be fresh.
  res.setHeader('Cache-Control', file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache')
  if (method === 'HEAD') res.end()
  else createReadStream(file).pipe(res)
  return true
}

const api = createApiMiddleware()

const server = createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  api(req, res, () => {
    const method = req.method ?? 'GET'
    if (method !== 'GET' && method !== 'HEAD') {
      res.statusCode = 404
      return res.end()
    }
    let pathname = '/'
    try {
      pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname)
    } catch {
      // Malformed URL: fall through to the app.
    }
    const file = path.join(DIST, path.normalize(pathname))
    // Never serve anything outside dist/; unknown paths get the app (routing is hash-based).
    const safe = file.startsWith(DIST + path.sep) ? file : path.join(DIST, 'index.html')
    void serveFile(res, safe, method)
      .then((ok) => ok || serveFile(res, path.join(DIST, 'index.html'), method))
      .then((ok) => {
        if (!ok) {
          res.statusCode = 500
          res.end('dist/ is missing. Run `npm run build:all` first.')
        }
      })
  })
})

server.listen(PORT, () => {
  const ai = process.env.ANTHROPIC_API_KEY ? 'Claude' : 'demo rules (no ANTHROPIC_API_KEY)'
  const beta = process.env.INVITE_CODES ? `invite codes on, ${process.env.DAILY_AI_LIMIT || 30} AI calls per code per day` : 'open (no INVITE_CODES)'
  console.log(`YM Job Board on http://localhost:${PORT} · AI: ${ai} · Access: ${beta}`)
  if (process.env.ANTHROPIC_API_KEY && !process.env.INVITE_CODES) {
    console.warn('Warning: anyone who can open this site can spend your API key. Set INVITE_CODES before sharing the link.')
  }
})
