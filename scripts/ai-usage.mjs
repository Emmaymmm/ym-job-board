// Summarise data/ai-log.jsonl: calls, failures, tokens and estimated cost per route and per day.
// Usage: npm run ai:usage [-- --days 30]
import { existsSync, readFileSync } from 'node:fs'

const LOG_FILE = 'data/ai-log.jsonl'
const daysArg = process.argv.indexOf('--days')
const days = daysArg > -1 ? Number(process.argv[daysArg + 1]) : Infinity
const since = Number.isFinite(days) ? Date.now() - days * 86_400_000 : 0

if (!existsSync(LOG_FILE)) {
  console.log(`No ${LOG_FILE} yet. Use an AI feature in the app (npm run dev) first.`)
  process.exit(0)
}

const records = readFileSync(LOG_FILE, 'utf8')
  .split('\n')
  .filter(Boolean)
  .flatMap((line) => {
    try {
      return [JSON.parse(line)]
    } catch {
      return []
    }
  })
  .filter((r) => Date.parse(r.ts) >= since)

const usd = (n) => `$${n.toFixed(n < 1 ? 4 : 2)}`

function group(keyOf) {
  const map = new Map()
  for (const r of records) {
    const g = map.get(keyOf(r)) ?? { calls: 0, failed: 0, input: 0, output: 0, cost: 0, unpriced: 0, ms: 0 }
    g.calls++
    if (!r.ok) g.failed++
    g.input += (r.tokens?.input ?? 0) + (r.tokens?.cacheWrite ?? 0) + (r.tokens?.cacheRead ?? 0)
    g.output += r.tokens?.output ?? 0
    if (r.costUsd == null) g.unpriced++
    else g.cost += r.costUsd
    g.ms += r.ms ?? 0
    map.set(keyOf(r), g)
  }
  return [...map.entries()]
}

function table(title, rows) {
  console.log(`\n${title}`)
  console.table(
    Object.fromEntries(
      rows.map(([key, g]) => [
        key,
        {
          calls: g.calls,
          failed: g.failed,
          'input tok': g.input,
          'output tok': g.output,
          'avg sec': +(g.ms / g.calls / 1000).toFixed(1),
          'avg cost': usd(g.cost / Math.max(g.calls - g.unpriced, 1)),
          'total cost': usd(g.cost) + (g.unpriced ? ` (+${g.unpriced} unpriced)` : ''),
        },
      ]),
    ),
  )
}

const total = records.reduce((s, r) => s + (r.costUsd ?? 0), 0)
const activeDays = new Set(records.map((r) => r.ts.slice(0, 10))).size
console.log(`${records.length} AI calls on ${activeDays} day(s)${Number.isFinite(days) ? ` in the last ${days} days` : ''}`)
console.log(`Estimated cost: ${usd(total)} total · ${usd(total / Math.max(activeDays, 1))} per active day`)
table('By feature (most expensive first)', group((r) => r.route).sort((a, b) => b[1].cost - a[1].cost))
table('By day', group((r) => r.ts.slice(0, 10)).sort((a, b) => a[0].localeCompare(b[0])))
console.log('\nCosts are estimates from token counts; check current Anthropic pricing before setting prices.')
