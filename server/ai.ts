// Local AI endpoints, mounted on the Vite dev/preview server so the API key
// stays in this Node process and never reaches the browser. The tasks themselves
// live in src/ai/engine.ts (the hosted site runs the same ones in the browser).
import Anthropic from '@anthropic-ai/sdk'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Connect, Plugin } from 'vite'
import { createRoutes, HttpError, toHttpError } from '../src/ai/engine'

const routes = createRoutes(() => new Anthropic())

function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', () => {
      try {
        resolve(JSON.parse(body || '{}'))
      } catch {
        reject(new HttpError(400, 'Invalid JSON body'))
      }
    })
    req.on('error', reject)
  })
}

function send(res: ServerResponse, status: number, data: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(data))
}

export function aiServer(env: Record<string, string>): Plugin {
  if (env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_API_KEY) process.env.ANTHROPIC_API_KEY = env.ANTHROPIC_API_KEY

  const middleware: Connect.NextHandleFunction = (req, res, next) => {
    // Lets the UI say honestly whether real AI is available, without exposing the key.
    if (req.method === 'GET' && req.url?.split('?')[0] === '/api/ai/status') {
      return send(res, 200, { configured: !!process.env.ANTHROPIC_API_KEY })
    }
    const handler = req.method === 'POST' && req.url ? routes[req.url.split('?')[0]] : undefined
    if (!handler) return next()
    readJson(req)
      .then(handler)
      .then((data) => send(res, 200, data))
      .catch((err) => {
        const e = toHttpError(err)
        if (e.status >= 500) console.error('[ai]', err)
        send(res, e.status, { error: e.message, code: e.code })
      })
  }

  return {
    name: 'ym-ai-server',
    configureServer: (server) => void server.middlewares.use(middleware),
    configurePreviewServer: (server) => void server.middlewares.use(middleware),
  }
}
