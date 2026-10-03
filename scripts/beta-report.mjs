// Closed beta report from data/*.jsonl: who came back, what they used, what AI cost, what they said.
// Usage: npm run beta:report   (run where the server's data/ folder is)
import { existsSync, readFileSync } from 'node:fs'

const read = (file) =>
  existsSync(file)
    ? readFileSync(file, 'utf8')
        .split('\n')
        .filter(Boolean)
        .flatMap((line) => {
          try {
            return [JSON.parse(line)]
          } catch {
            return []
          }
        })
    : []

const events = read('data/events.jsonl')
const ai = read('data/ai-log.jsonl').filter((r) => r.user)
const feedback = read('data/feedback.jsonl')

if (!events.length && !ai.length && !feedback.length) {
  console.log('No beta data yet. It appears in data/ once testers use the site with an invite code.')
  process.exit(0)
}

const day = (ts) => ts.slice(0, 10)
const DAY_MS = 86_400_000
const usd = (n) => `$${n.toFixed(n < 1 ? 4 : 2)}`

const testers = new Map()
const tester = (code) => {
  if (!testers.has(code)) testers.set(code, { days: new Set(), first: '', last: '', views: 0, added: 0, aiCalls: 0, aiFailed: 0, cost: 0, features: new Set() })
  return testers.get(code)
}
const seen = (t, ts) => {
  t.days.add(day(ts))
  if (!t.first || ts < t.first) t.first = ts
  if (!t.last || ts > t.last) t.last = ts
}

for (const e of events) {
  const t = tester(e.user)
  seen(t, e.ts)
  if (e.name === 'page_view' || e.name === 'app_open') t.views++
  if (e.name === 'applications_added') t.added += Number(e.props?.count) || 1
}
for (const r of ai) {
  const t = tester(r.user)
  seen(t, r.ts)
  t.aiCalls++
  if (!r.ok) t.aiFailed++
  t.cost += r.costUsd ?? 0
  t.features.add(r.route.replace('/api/ai/', ''))
}

// Activated: used an AI feature successfully or added an application. Returned: active again 7+ days after first visit.
const rows = [...testers.entries()].map(([code, t]) => {
  const activated = t.aiCalls - t.aiFailed > 0 || t.added > 0
  const returned = [...t.days].some((d) => Date.parse(d) - Date.parse(day(t.first)) >= 7 * DAY_MS)
  return { code, t, activated, returned }
})

const n = rows.length
const pct = (k) => `${rows.filter((r) => r[k]).length}/${n} (${Math.round((rows.filter((r) => r[k]).length / Math.max(n, 1)) * 100)}%)`
const totalCost = rows.reduce((s, r) => s + r.t.cost, 0)
console.log(`Testers seen: ${n} · activated ${pct('activated')} · came back after 7+ days ${pct('returned')}`)
console.log(`AI cost: ${usd(totalCost)} total · ${usd(totalCost / Math.max(n, 1))} per tester`)

console.log('\nPer tester')
console.table(
  Object.fromEntries(
    rows
      .sort((a, b) => b.t.days.size - a.t.days.size)
      .map(({ code, t, activated, returned }) => [
        code,
        {
          'first seen': day(t.first),
          'last seen': day(t.last),
          'active days': t.days.size,
          'page views': t.views,
          'apps added': t.added,
          'AI calls': t.aiCalls,
          'AI cost': usd(t.cost),
          activated,
          'returned 7d+': returned,
        },
      ]),
  ),
)

const pageCounts = {}
for (const e of events) if (e.name === 'page_view' || e.name === 'app_open') pageCounts[e.props?.page ?? '?'] = (pageCounts[e.props?.page ?? '?'] ?? 0) + 1
const featureUsers = {}
for (const { t } of rows) for (const f of t.features) featureUsers[f] = (featureUsers[f] ?? 0) + 1
console.log('\nPages viewed')
console.table(Object.fromEntries(Object.entries(pageCounts).sort((a, b) => b[1] - a[1]).map(([p, c]) => [p, { views: c }])))
console.log('\nAI features: how many testers used each')
console.table(Object.fromEntries(Object.entries(featureUsers).sort((a, b) => b[1] - a[1]).map(([f, c]) => [f, { testers: c }])))

if (feedback.length) {
  const rated = feedback.filter((f) => f.rating)
  console.log(`\nFeedback: ${feedback.length} message(s)${rated.length ? ` · average usefulness ${(rated.reduce((s, f) => s + f.rating, 0) / rated.length).toFixed(1)}/5` : ''}`)
  for (const f of feedback.slice(-30)) console.log(`- [${day(f.ts)} · ${f.user} · ${f.page}${f.rating ? ` · ${f.rating}/5` : ''}] ${f.message}`)
}
