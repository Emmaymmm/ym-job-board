// Per-call AI usage log: one JSON line per /api/ai/* request in data/ai-log.jsonl.
// Lets you see what each feature really costs before choosing a pricing model.
// Set AI_LOG_PAYLOADS=true to also keep the request body and result, so real
// calls can later be replayed as test cases. Payloads are only kept for your own
// calls, never for beta testers' (calls made with an invite code).
import type Anthropic from '@anthropic-ai/sdk'
import { AsyncLocalStorage } from 'node:async_hooks'
import { appendFile, mkdir } from 'node:fs/promises'
import path from 'node:path'

export const LOG_FILE = path.join(process.cwd(), 'data', 'ai-log.jsonl')

/** USD per million tokens. Estimates only: check current pricing before relying on them. */
const PRICES: Record<string, { input: number; output: number; cacheRead: number }> = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.2 },
  'claude-haiku-4-5': { input: 1, output: 5, cacheRead: 0.1 },
}
/** 5-minute cache writes cost 1.25× input. */
const CACHE_WRITE_MULTIPLIER = 1.25
/** Web search is billed per search on top of tokens. */
const WEB_SEARCH_USD = 0.01

interface Totals {
  input: number
  output: number
  cacheWrite: number
  cacheRead: number
  webSearches: number
  webFetches: number
}

interface CallContext {
  turns: number
  models: Set<string>
  totals: Totals
  costUsd: number
  pricedAll: boolean
}

const store = new AsyncLocalStorage<CallContext>()

/** Run one route handler with usage tracking; the record is written when it settles. `user` is the beta invite code, if any. */
export async function trackCall<T>(route: string, user: string, body: unknown, run: () => Promise<T>): Promise<T> {
  const ctx: CallContext = {
    turns: 0,
    models: new Set(),
    totals: { input: 0, output: 0, cacheWrite: 0, cacheRead: 0, webSearches: 0, webFetches: 0 },
    costUsd: 0,
    pricedAll: true,
  }
  const started = Date.now()
  const finish = (ok: boolean, extra: Record<string, unknown>) =>
    writeRecord({
      ts: new Date(started).toISOString(),
      route,
      ...(user ? { user } : {}),
      ok,
      ms: Date.now() - started,
      turns: ctx.turns,
      models: [...ctx.models],
      tokens: ctx.totals,
      // null when a model had no price entry, so a wrong total is never shown as exact.
      costUsd: ctx.pricedAll ? Math.round(ctx.costUsd * 1e6) / 1e6 : null,
      ...extra,
    })

  try {
    const keepPayloads = payloadsEnabled() && !user
    const result = await store.run(ctx, run)
    finish(true, keepPayloads ? { request: body, result } : {})
    return result
  } catch (err) {
    finish(false, {
      error: err instanceof Error ? err.message : String(err),
      ...(payloadsEnabled() && !user ? { request: body } : {}),
    })
    throw err
  }
}

/** Add one Messages API response to the current call's totals. */
export function recordResponse(response: Anthropic.Beta.BetaMessage) {
  const ctx = store.getStore()
  if (!ctx) return
  const u = response.usage
  const t = {
    input: u.input_tokens,
    output: u.output_tokens,
    cacheWrite: u.cache_creation_input_tokens ?? 0,
    cacheRead: u.cache_read_input_tokens ?? 0,
    webSearches: u.server_tool_use?.web_search_requests ?? 0,
    webFetches: u.server_tool_use?.web_fetch_requests ?? 0,
  }
  ctx.turns++
  ctx.models.add(response.model)
  for (const k of Object.keys(t) as (keyof Totals)[]) ctx.totals[k] += t[k]

  const price = PRICES[response.model]
  if (!price) {
    ctx.pricedAll = false
    return
  }
  ctx.costUsd +=
    (t.input * price.input +
      t.cacheWrite * price.input * CACHE_WRITE_MULTIPLIER +
      t.cacheRead * price.cacheRead +
      t.output * price.output) /
      1e6 +
    t.webSearches * WEB_SEARCH_USD
}

function payloadsEnabled() {
  return /^(1|true|yes)$/i.test(process.env.AI_LOG_PAYLOADS ?? '')
}

function writeRecord(record: Record<string, unknown>) {
  // Logging must never break the AI call itself.
  mkdir(path.dirname(LOG_FILE), { recursive: true })
    .then(() => appendFile(LOG_FILE, JSON.stringify(record) + '\n'))
    .catch((err) => console.error('[ai] could not write usage log:', err))
}
