// "Scan this page": reads the job listings on the page the user is looking at and
// asks DeepSeek (the user's own key) which ones fit her profile. Grounded: a job's
// link must be one of the page's own links, otherwise it falls back to the page URL.
import type { AutofillProfile } from '../../../src/shared/autofill'

export interface PageDump {
  url: string
  title: string
  text: string
  links: Array<{ text: string; href: string }>
}

export interface ScannedJob {
  title: string
  company: string
  location: string
  link: string
  /** 0–100 */
  fit: number
  reason: string
  gap: string
}

/** Runs inside the page (chrome.scripting.executeScript); must not reference anything outside. */
export function dumpPage(): PageDump {
  const seen = new Set<string>()
  const links: PageDump['links'] = []
  for (const a of Array.from(document.querySelectorAll('a[href]')) as HTMLAnchorElement[]) {
    const text = (a.innerText || a.getAttribute('aria-label') || a.title || '').replace(/\s+/g, ' ').trim()
    const href = a.href
    if (!/^https?:/.test(href) || text.length < 2 || text.length > 160 || seen.has(href)) continue
    seen.add(href)
    links.push({ text, href })
    if (links.length >= 500) break
  }
  return { url: location.href, title: document.title, text: (document.body?.innerText ?? '').replace(/\n{3,}/g, '\n\n').slice(0, 45000), links }
}

export function profileSummary(p: AutofillProfile | null, preferences: string): string {
  if (!p) return preferences ? `Job preferences:\n${preferences}` : ''
  const lines = [
    preferences && `Job preferences (求职意向):\n${preferences}`,
    p.education.length && `Education:\n${p.education.map((e) => `- ${e.school}, ${e.degree} ${e.major} (${e.start}–${e.end})`).join('\n')}`,
    p.experiences.length && `Experience:\n${p.experiences.map((e) => `- ${e.title} at ${e.company} (${e.start}–${e.current ? 'now' : e.end})${e.summary ? `: ${e.summary.slice(0, 300)}` : ''}`).join('\n')}`,
    p.skills.length && `Skills: ${p.skills.join(', ')}`,
    p.facts.length && `Facts:\n${p.facts.slice(0, 30).map((f) => `- ${f.text}`).join('\n')}`,
  ]
  return lines.filter(Boolean).join('\n\n')
}

const SYSTEM = `You help a job seeker screen a job-listing page. You get her profile and the page's visible text and links.
Find every job opening shown on the page (one page can be a list of many jobs, or a single job).
For each, judge how well it fits her profile and preferences (seniority: she is a new graduate; language; location; field).
Reply with JSON only: {"jobs":[{"title":"","company":"","location":"","link":"","fit":0,"reason":"","gap":""}]}
- link: copy the exact URL of that job from the page links; "" if none.
- fit: 0-100. reason: one short sentence on why it fits. gap: one short sentence on the main mismatch or risk, "" if none.
- Write reason and gap in the requested language. Only report jobs that appear on the page; never invent. If there are none, return {"jobs":[]}.`

export function scanPrompt(dump: PageDump, profile: string, lang: 'zh' | 'en'): { system: string; user: string } {
  const links = dump.links.map((l) => `${l.text} → ${l.href}`).join('\n').slice(0, 20000)
  return {
    system: SYSTEM,
    user: `Language for reason/gap: ${lang === 'zh' ? 'Simplified Chinese' : 'English'}\n\n<profile>\n${profile || '(not synced)'}\n</profile>\n\n<page url="${dump.url}" title="${dump.title}">\n${dump.text}\n</page>\n\n<links>\n${links}\n</links>`,
  }
}

const norm = (u: string) => u.trim().replace(/#.*$/, '').replace(/\/+$/, '').toLowerCase()

/** Validates the model's answer: keeps well-formed jobs, grounds links, sorts by fit. */
export function parseScan(raw: unknown, dump: PageDump): ScannedJob[] {
  const list = Array.isArray((raw as { jobs?: unknown })?.jobs) ? (raw as { jobs: unknown[] }).jobs : []
  const hrefs = new Map(dump.links.map((l) => [norm(l.href), l.href]))
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  return list
    .map((j) => j as Record<string, unknown>)
    .filter((j) => str(j.title))
    .map((j) => ({
      title: str(j.title).slice(0, 140),
      company: str(j.company).slice(0, 100),
      location: str(j.location).slice(0, 80),
      // A link not on the page is replaced by the page link whose text is the job title, else the page itself.
      link: hrefs.get(norm(str(j.link))) ?? dump.links.find((l) => l.text.toLowerCase().includes(str(j.title).toLowerCase()))?.href ?? dump.url,
      fit: Math.max(0, Math.min(100, Math.round(Number(j.fit) || 0))),
      reason: str(j.reason).slice(0, 300),
      gap: str(j.gap).slice(0, 300),
    }))
    .sort((a, b) => b.fit - a.fit)
    .slice(0, 40)
}

export async function askDeepseek(key: string, system: string, user: string): Promise<unknown> {
  let res: Response
  try {
    res = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: 'deepseek-flash', temperature: 0.2, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
    })
  } catch {
    throw new Error('network')
  }
  if (res.status === 401) throw new Error('key')
  if (res.status === 402) throw new Error('balance')
  if (!res.ok) throw new Error(`http ${res.status}`)
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> }
  const text = data.choices?.[0]?.message?.content ?? ''
  try {
    return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
  } catch {
    throw new Error('format')
  }
}
