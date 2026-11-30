// Runs the AI tasks straight from the browser with the key saved in Settings.
// Used on the hosted site (GitHub Pages), which has no server of its own.
// Loaded only when needed, so the SDK is not in the main bundle.
import Anthropic from '@anthropic-ai/sdk'
import { CodedError, isErrorCode } from '../lib/errors'
import { createRoutes, toHttpError } from './engine'

let cached: { key: string; routes: ReturnType<typeof createRoutes> } | null = null

export async function runInBrowser(path: string, body: unknown, apiKey: string): Promise<unknown> {
  if (cached?.key !== apiKey) cached = { key: apiKey, routes: createRoutes(() => new Anthropic({ apiKey, dangerouslyAllowBrowser: true })) }
  const handler = cached.routes[path]
  if (!handler) throw new CodedError('not_found')
  try {
    return await handler(body)
  } catch (err) {
    const e = toHttpError(err)
    if (isErrorCode(e.code)) throw new CodedError(e.code, e.message)
    throw new Error(e.message)
  }
}
