// Job search with the user's own keys: Tavily searches the web, DeepSeek plans the
// searches and turns the results into opportunities. Runs in the browser, so it
// works on the hosted site (both APIs accept browser requests). Loaded only when used.
//
// Grounding: DeepSeek never browses. It only sees the search results we pass it,
// and any opportunity whose link isn't one of those results is dropped.
import { z } from 'zod'
import { searchPrompt, SEARCH_SYSTEM } from '../lib/prompts'
import { SearchOpportunitySchema, SearchResultSchema, type SearchRequest } from '../lib/schemas'

type Keys = { deepseek: string; tavily: string }
type Result = z.infer<typeof SearchResultSchema>
interface Hit {
  title: string
  url: string
  content: string
  score: number
  published?: string
}

const msg = (lang: SearchRequest['language'], zh: string, en: string) => (lang === 'zh' ? zh : en)

async function deepseek(key: string, system: string, user: string, lang: SearchRequest['language']): Promise<unknown> {
  let res: Response
  try {
    res = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: 'deepseek-flash',
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
    })
  } catch {
    throw new Error(msg(lang, '连不上 DeepSeek，请检查网络。', 'Could not reach DeepSeek — check your connection.'))
  }
  if (res.status === 401) throw new Error(msg(lang, 'DeepSeek API key 无效，请在「设置」里重新填写。', 'The DeepSeek API key was rejected — re-enter it in Settings.'))
  if (res.status === 402) throw new Error(msg(lang, 'DeepSeek 账户余额不足，请先充值。', 'Your DeepSeek balance is empty — top it up first.'))
  if (!res.ok) throw new Error(msg(lang, `DeepSeek 出错了（${res.status}），请稍后再试。`, `DeepSeek returned an error (${res.status}). Try again shortly.`))
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> }
  const text = data.choices?.[0]?.message?.content ?? ''
  try {
    return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
  } catch {
    throw new Error(msg(lang, 'DeepSeek 返回的格式不对，请再搜一次。', 'DeepSeek replied in an unexpected format — search again.'))
  }
}

async function tavily(key: string, query: string): Promise<Hit[]> {
  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ query, search_depth: 'advanced', max_results: 8, include_answer: false, include_raw_content: false, time_range: 'year' }),
  })
  if (!res.ok) throw Object.assign(new Error(`tavily ${res.status}`), { status: res.status })
  const data = (await res.json()) as { results?: Array<{ title?: string; url?: string; content?: string; score?: number; published_date?: string }> }
  return (data.results ?? [])
    .filter((r) => r.url)
    .map((r) => ({ title: r.title ?? '', url: r.url!, content: (r.content ?? '').replace(/\s+/g, ' ').trim(), score: r.score ?? 0, published: r.published_date }))
}

const normUrl = (u: string) => u.trim().replace(/[#?].*$/, '').replace(/\/+$/, '').toLowerCase()

const PLAN_SYSTEM = `You plan web searches that find open job postings for one candidate.
Return JSON: {"queries": string[]} with 6 to 8 search-engine queries.
- Follow each market's keywords and strategy; use market-native job titles (Chinese titles for China, English for International).
- Mix: company career / campus pages (校招, 应届生, 2026届, 2027届, graduate program), job boards, and recent hiring announcements.
- When a preferred source has a domain, some queries may use "site:domain".
- Each query short (under 12 words). No explanations.`

const EXTRACT_SYSTEM = `${SEARCH_SYSTEM}

You do not have a search tool here. Instead you are given numbered web search results (title, URL, date, excerpt). Report only postings that these results show; sourceUrl must be copied exactly from one of the result URLs. If a result is a list page with several roles, report each relevant role with that list page as sourceUrl. Skip results that are not job postings, are clearly closed, or are older hiring seasons.

Reply with one JSON object that matches this JSON Schema:
`

/**
 * Full pipeline: plan queries → search in parallel → hand the deduplicated results
 * to DeepSeek → keep only opportunities whose link came from the results.
 */
export async function runOwnSearch(req: SearchRequest, keys: Keys): Promise<Result> {
  const lang = req.language
  const base = searchPrompt(req)

  // 1. Plan the searches.
  const plan = z.object({ queries: z.array(z.string()) }).safeParse(await deepseek(keys.deepseek, PLAN_SYSTEM, base, lang))
  const queries = [...new Set((plan.success ? plan.data.queries : []).map((q) => q.trim()).filter(Boolean))].slice(0, 8)
  if (!queries.length) throw new Error(msg(lang, '没能生成搜索关键词，请换个说法再试。', 'Could not plan the searches — rephrase and try again.'))

  // 2. Search. One failed query doesn't stop the rest; a rejected key does.
  const settled = await Promise.allSettled(queries.map((q) => tavily(keys.tavily, q)))
  const failed = settled.filter((s): s is PromiseRejectedResult => s.status === 'rejected')
  const status = (failed[0]?.reason as { status?: number } | undefined)?.status
  if (failed.length === settled.length) {
    if (status === 401 || status === 403) throw new Error(msg(lang, 'Tavily API key 无效，请在「设置」里重新填写。', 'The Tavily API key was rejected — re-enter it in Settings.'))
    if (status === 429 || status === 432 || status === 433) throw new Error(msg(lang, 'Tavily 本月免费额度用完了，或请求太频繁，请稍后再试。', 'Tavily usage limit reached — try again later.'))
    throw new Error(msg(lang, '搜索失败，请检查网络后再试。', 'Search failed — check your connection and try again.'))
  }

  const seen = new Map<string, Hit>()
  for (const s of settled) if (s.status === 'fulfilled') for (const h of s.value) if (!seen.has(normUrl(h.url)) || seen.get(normUrl(h.url))!.score < h.score) seen.set(normUrl(h.url), h)
  const hits = [...seen.values()].sort((a, b) => b.score - a.score).slice(0, 30)
  if (!hits.length) return { opportunities: [] }

  // 3. Turn results into opportunities, grounded in what was found.
  const results = hits.map((h, i) => `[${i + 1}] ${h.title}\nURL: ${h.url}${h.published ? `\nDate: ${h.published.slice(0, 10)}` : ''}\n${h.content.slice(0, 700)}`).join('\n\n')
  const { $schema: _s, ...schema } = z.toJSONSchema(SearchResultSchema) as Record<string, unknown>
  const raw = await deepseek(keys.deepseek, EXTRACT_SYSTEM + JSON.stringify(schema), `${base}\n\n<search_results>\n${results}\n</search_results>`, lang)

  const list = Array.isArray((raw as { opportunities?: unknown })?.opportunities) ? (raw as { opportunities: unknown[] }).opportunities : []
  const urls = new Set(hits.map((h) => normUrl(h.url)))
  const opportunities = list
    .map((o) => SearchOpportunitySchema.safeParse(o))
    .filter((p) => p.success)
    .map((p) => p.data)
    .filter((o) => urls.has(normUrl(o.sourceUrl)))
    .map((o) => ({ ...o, fitEstimate: Math.max(0, Math.min(100, Math.round(o.fitEstimate))) }))
    .slice(0, req.limit)
  return { opportunities }
}
