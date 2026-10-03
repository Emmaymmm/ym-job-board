// Measurable signals in a spoken answer: duration, how late the direct answer
// begins, fillers, repetition, "we" vs "I", evidence and role keywords.
// Literal and deterministic — they describe the text, they do not judge it.
// Demo mode uses them alone; Claude receives them as facts alongside the answer.
import type { IssueKey } from './schemas'

export type AnswerLang = 'en' | 'zh'
export type QuestionKind = 'intro' | 'motivation' | 'behavioral' | 'experience' | 'technical' | 'short' | 'other'
export type DurationLabel = 'very_short' | 'possibly_short' | 'appropriate' | 'possibly_long' | 'very_long'

const CJK = /[一-鿿]/g
export function detectLang(text: string): AnswerLang {
  const cjk = text.match(CJK)?.length ?? 0
  const latin = text.match(/[a-z]/gi)?.length ?? 0
  return cjk > latin / 3 ? 'zh' : 'en'
}

export function questionKind(q: string): QuestionKind {
  const s = q.toLowerCase()
  if (/tell me (a bit |a little )?about yourself|introduce yourself|walk me through your (background|resume|cv|career)|自我介绍|介绍一下(你)?自己|介绍下(你)?自己/.test(s)) return 'intro'
  if (/(any|have) questions for (us|me)|你有什么(问题|想问)|有什么想问/.test(s)) return 'short'
  if (/notice period|salary|expected (pay|compensation)|when can you start|start date|visa|relocat|期望薪资|薪资|到岗|签证|离职/.test(s)) return 'short'
  if (/tell me about a time|describe a (time|situation)|give (me )?an example|have you ever|share an example|举个例子|讲一个|讲讲.*(经历|一次)|有没有.*(经历|经验)|遇到过/.test(s)) return 'behavioral'
  if (/^why\b|why (do|are|would|did|have) you|why (this|our|us|ai|the)|what attracts|what draws|为什么|动机|吸引你/.test(s)) return 'motivation'
  if (/how would you (design|build|approach|solve)|explain|what is the difference|difference between|architecture|技术|架构|怎么实现|如何设计|原理/.test(s)) return 'technical'
  if (/walk me through|your (role|experience|project)|what did you (do|work)|介绍.{0,6}(项目|经历|工作)|负责什么|做了什么/.test(s)) return 'experience'
  return 'other'
}

/** Typical spoken length (seconds) by question kind — guidance, not a rule. */
export const EXPECTED: Record<QuestionKind, [number, number]> = {
  intro: [60, 120],
  motivation: [30, 90],
  behavioral: [90, 180],
  experience: [60, 150],
  technical: [45, 180],
  short: [5, 40],
  other: [30, 120],
}

export function durationLabel(sec: number, kind: QuestionKind): DurationLabel {
  const [min, max] = EXPECTED[kind]
  if (sec < min * 0.4) return 'very_short'
  if (sec < min) return 'possibly_short'
  if (sec > max * 1.6) return 'very_long'
  if (sec > max) return 'possibly_long'
  return 'appropriate'
}

/** Spoken length at a typical pace (~150 English words or ~240 Chinese characters a minute). */
export function estimateSeconds(text: string, lang = detectLang(text)): number {
  if (lang === 'zh') return Math.round((text.match(CJK)?.length ?? 0) / 4 + (text.match(/[a-z]+/gi)?.length ?? 0) / 2.5)
  return Math.round((text.match(/\S+/g)?.length ?? 0) / 2.5)
}

export const fmtDuration = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`

export function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?。！？；;])\s*|\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

const BACKGROUND_EN = /\b(when i was|back (in|when|then)|in my (previous|last|first|old)|during my|at (that|the) time|i (graduated|studied|majored)|before (that|this)|my background|i started (my career|out)|growing up|in (19|20)\d{2})\b/i
const BACKGROUND_ZH = /(当时|那时候|那时|之前|以前|毕业|大学|读书|本科|研究生|一开始|最早|背景是|在.{0,8}的时候)/

const DIRECT: Record<QuestionKind, { en: RegExp; zh: RegExp } | null> = {
  motivation: {
    en: /\b(because|the (main |key |biggest )?reason|i want|i'd (like|love)|i'?m (really )?(interested|excited|drawn)|i am (really )?(interested|excited|drawn)|what (attracts|excites|draws) me|i chose|i choose|that'?s why|this is why|so i (want|decided|applied))\b/i,
    zh: /(因为|原因|我想|我希望|吸引我|我选择|所以我|主要是|最重要的是)/,
  },
  intro: { en: /\b(i am|i'?m|currently|right now|i work|my name)\b/i, zh: /(我是|我叫|目前|现在我|我现在|我在.{0,10}(做|担任|负责))/ },
  behavioral: { en: /\b(one (time|example)|for example|a (good |recent )?example|i (led|managed|handled|owned|worked on|was responsible))\b/i, zh: /(有一次|比如|例如|举个例子|我负责|我主导|我当时负责)/ },
  experience: null,
  technical: null,
  short: null,
  other: null,
}

const STOP_EN = new Set('a an the and or but so to of in on at for with is are was were be been it this that i we you my our me us they them he she as by from have has had do did not just really very also then there their what which who about into out up can could would will'.split(' '))
const contentTokens = (s: string) => (s.toLowerCase().match(/[a-z0-9+#]+/g) ?? []).filter((t) => !STOP_EN.has(t) && t.length > 2)

function tokenOverlap(a: string, b: string): number {
  const ta = new Set(contentTokens(a))
  if (!ta.size) return 0
  const tb = new Set(contentTokens(b))
  let n = 0
  for (const t of ta) if (tb.has(t)) n++
  return n / ta.size
}

const FILLERS: Record<AnswerLang, Array<{ word: string; re: RegExp }>> = {
  en: [
    { word: 'um', re: /\bu+m+\b/gi },
    { word: 'uh', re: /\bu+h+\b/gi },
    { word: 'like', re: /(,\s*like\b|\blike,)/gi },
    { word: 'basically', re: /\bbasically\b/gi },
    { word: 'you know', re: /\byou know\b/gi },
    { word: 'actually', re: /\bactually\b/gi },
    { word: 'kind of', re: /\bkind of\b/gi },
    { word: 'sort of', re: /\bsort of\b/gi },
    { word: 'I mean', re: /\bi mean\b/gi },
  ],
  zh: [
    { word: '嗯', re: /嗯/g },
    { word: '呃', re: /呃/g },
    { word: '然后', re: /然后/g },
    { word: '就是', re: /就是/g },
    { word: '其实', re: /其实/g },
    { word: '可能', re: /可能/g },
    { word: '那个', re: /那个/g },
  ],
}

function repeatedIdeas(text: string, lang: AnswerLang): Array<{ phrase: string; count: number }> {
  const counts = new Map<string, number>()
  if (lang === 'en') {
    const toks = contentTokens(text)
    for (let n = 3; n >= 2; n--)
      for (let i = 0; i + n <= toks.length; i++) {
        const g = toks.slice(i, i + n).join(' ')
        counts.set(g, (counts.get(g) ?? 0) + 1)
      }
  } else {
    const clean = text.replace(/[^一-鿿A-Za-z0-9]/g, '').replace(/然后|就是|其实|那个|嗯|呃|我们|我/g, '|')
    for (const part of clean.split('|'))
      for (let i = 0; i + 4 <= part.length; i++) {
        const g = part.slice(i, i + 4)
        counts.set(g, (counts.get(g) ?? 0) + 1)
      }
  }
  const picked: Array<{ phrase: string; count: number }> = []
  const ranked = [...counts.entries()].filter(([g, c]) => c >= (lang === 'en' && !g.includes(' ', g.indexOf(' ') + 1) ? 4 : 3)).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
  for (const [phrase, count] of ranked) {
    if (picked.some((p) => p.phrase.includes(phrase) || phrase.includes(p.phrase) || (lang === 'zh' && [...phrase].filter((ch) => p.phrase.includes(ch)).length >= 2))) continue
    picked.push({ phrase, count })
    if (picked.length === 2) break
  }
  return picked
}

const YEARS = /\b(19|20)\d{2}\b/g
const METRIC = /\d|%|percent|百分|倍|[一二三四五六七八九十两几]+(个|位|家|次|倍|万|千|百)/i
// Outcomes, not actions: "launched" or "上线" says what was done, not what changed.
const RESULT_EN = /\b(result(ed|s)?|increas|reduc|improv|grew|grow|sav(ed|ing)|achiev|led to|so that|outcome|impact|boost|won|adopted|more often|fewer|faster)/i
const RESULT_ZH = /(结果|最终|提升|增长|降低|减少|节省|达成|带来|效果|成果|拿到|变多|变少|更快)/
/** "I" doing something — personal action, not background ("I studied") or motivation ("I want"). */
const I_ACTION_EN = /\bI\s+(?:\w+\s+){0,2}?(led|built|owned|managed|designed|decided|launched|created|ran|drove|coordinated|analy[sz]ed|wrote|set up|negotiated|handled|delivered|proposed|organi[sz]ed|trained|mapped|automated)\b/i
const I_ACTION_ZH = /我(?!们)(?:自己|个人|主要)?(负责|主导|搭建|推动|设计|决定|协调|带领|做了|写了|对接|梳理|建立|组织)/

/** Literal mention with word boundaries for Latin terms ("AI" is not in "campaign"). */
export function mentions(text: string, term: string): boolean {
  const t = term.trim().toLowerCase()
  if (!t) return false
  if (/[\u4e00-\u9fff]/.test(t)) return text.includes(term.trim())
  return new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`).test(text.toLowerCase())
}

export interface DirectAnswer {
  sentence: string
  /** Where it begins, as a share of the answer (0 = first word). */
  ratio: number
  /** Seconds from the start of the answer, when timestamps (or a duration) allow it. */
  seconds: number | null
  late: boolean
}

export interface AnswerSignals {
  lang: AnswerLang
  kind: QuestionKind
  /** Words (English) or characters (Chinese). */
  length: number
  durationSeconds: number
  durationEstimated: boolean
  durationLabel: DurationLabel
  expected: [number, number]
  direct: DirectAnswer | null
  backgroundShare: number
  fillers: Array<{ word: string; count: number }>
  /** Enough fillers to mention — context matters, so most uses are not flagged. */
  fillerFlag: boolean
  repeated: Array<{ phrase: string; count: number }>
  we: number
  i: number
  ownershipUnclear: boolean
  hasMetric: boolean
  hasResult: boolean
  relevanceHits: string[]
  relevanceChecked: boolean
  issues: IssueKey[]
}

export interface AnswerInput {
  question: string
  answer: string
  /** Measured from timestamps; null/undefined → estimated from length. */
  durationSeconds?: number | null
  /** JD keywords and role words, for the role-connection check. */
  keywords?: string[]
  /** Timestamped pieces of the answer (start = seconds from the answer's start). */
  pieces?: Array<{ text: string; start: number | null }>
  /** Sentence an AI identified as the direct answer, to override the heuristic. */
  directQuote?: string
}

export function analyzeAnswer(x: AnswerInput): AnswerSignals {
  const text = x.answer.trim()
  const lang = detectLang(text || x.question)
  const kind = questionKind(x.question)
  const length = lang === 'zh' ? (text.match(CJK)?.length ?? 0) : (text.match(/\S+/g)?.length ?? 0)
  const measured = typeof x.durationSeconds === 'number' && x.durationSeconds > 0
  const durationSeconds = measured ? Math.round(x.durationSeconds!) : estimateSeconds(text, lang)
  const sents = sentences(text)
  const bg = lang === 'zh' ? BACKGROUND_ZH : BACKGROUND_EN

  // Where the direct answer begins.
  let directIdx = -1
  if (x.directQuote?.trim()) {
    const q = x.directQuote.trim().slice(0, 40)
    directIdx = sents.findIndex((s) => s.includes(q) || q.includes(s.slice(0, 30)))
  }
  if (directIdx < 0) {
    const markers = DIRECT[kind]
    directIdx = sents.findIndex((s) => (markers ? markers[lang].test(s) : false) || (!bg.test(s) && tokenOverlap(x.question, s) >= 0.34))
    if (directIdx < 0 && !markers) directIdx = sents.findIndex((s) => !bg.test(s))
  }
  let direct: DirectAnswer | null = null
  if (directIdx >= 0 && text) {
    const offset = text.indexOf(sents[directIdx])
    const ratio = Math.max(0, offset) / Math.max(1, text.length)
    let seconds: number | null = measured ? Math.round(ratio * durationSeconds) : null
    // With timestamps, a sentence that opens a piece starts at that piece's timestamp.
    const head = sents[directIdx].slice(0, 24)
    const piece = x.pieces?.find((p) => p.start != null && p.text.trim().startsWith(head))
    if (piece?.start != null) seconds = Math.round(piece.start)
    const late = directIdx > 0 && sents.length >= 3 && ratio >= (kind === 'behavioral' ? 0.45 : 0.3)
    direct = { sentence: sents[directIdx], ratio, seconds, late }
  }
  const before = directIdx > 0 ? sents.slice(0, directIdx) : []
  const backgroundShare = before.filter((s) => bg.test(s)).join('').length / Math.max(1, text.length)

  const fillers = FILLERS[lang].map((f) => ({ word: f.word, count: text.match(f.re)?.length ?? 0 })).filter((f) => f.count > 0)
  const fillerTotal = fillers.reduce((n, f) => n + f.count, 0)
  const fillerFlag = lang === 'en' ? fillerTotal >= 4 && fillerTotal / Math.max(1, length) > 0.03 : fillers.some((f) => f.count >= 5) && fillerTotal / Math.max(1, length) > 0.02

  const repeated = repeatedIdeas(text, lang)
  const we = lang === 'zh' ? (text.match(/我们/g)?.length ?? 0) : (text.match(/\b(we|our|us|we're|we've)\b/gi)?.length ?? 0)
  const i = lang === 'zh' ? (text.match(/我(?!们)/g)?.length ?? 0) : (text.match(/\b(i|my|me|i'm|i've|i'd)\b/gi)?.length ?? 0)
  const iActions = sents.filter((s) => (lang === 'zh' ? I_ACTION_ZH : I_ACTION_EN).test(s)).length
  // Team language dominates, or "I" never does anything — either way, personal contribution is unclear.
  const ownershipUnclear = we >= 3 && (we > i || iActions === 0)
  const plain = text.replace(YEARS, '')
  const hasMetric = METRIC.test(plain)
  const hasResult = (lang === 'zh' ? RESULT_ZH : RESULT_EN).test(text)
  const keywords = (x.keywords ?? []).filter((k) => k.trim().length > 1)
  const relevanceHits = keywords.filter((k) => mentions(text, k))
  const relevanceChecked = keywords.length > 0 && ['intro', 'motivation', 'experience', 'behavioral'].includes(kind)
  const label = durationLabel(durationSeconds, kind)
  const story = kind === 'behavioral' || kind === 'experience'

  const issues: IssueKey[] = []
  if (text) {
    if (direct?.late) issues.push('late_direct_answer')
    if (backgroundShare > 0.35 && before.length >= 2) issues.push('long_background')
    if (ownershipUnclear) issues.push('unclear_ownership')
    if (story && !hasMetric) issues.push('missing_evidence')
    if (story && !hasResult) issues.push('missing_result')
    if (label === 'very_long') issues.push('long_answer')
    if (label === 'very_short') issues.push('short_answer')
    if (repeated.length) issues.push('repetition')
    if (fillerFlag) issues.push('fillers')
    if (relevanceChecked && !relevanceHits.length) issues.push('weak_role_link')
  }
  return {
    lang,
    kind,
    length,
    durationSeconds,
    durationEstimated: !measured,
    durationLabel: label,
    expected: EXPECTED[kind],
    direct,
    backgroundShare,
    fillers,
    fillerFlag,
    repeated,
    we,
    i,
    ownershipUnclear,
    hasMetric,
    hasResult,
    relevanceHits,
    relevanceChecked,
    issues,
  }
}

/** The signals as plain facts, for an AI prompt. */
export function signalLines(s: AnswerSignals): string[] {
  const out = [`Question type: ${s.kind}; typical length ${s.expected[0]}–${s.expected[1]}s`, `Duration: ${s.durationSeconds}s${s.durationEstimated ? ' (estimated from length)' : ''} → ${s.durationLabel}`]
  if (s.direct) out.push(`Direct answer begins ${Math.round(s.direct.ratio * 100)}% into the answer${s.direct.seconds != null ? ` (~${s.direct.seconds}s)` : ''}: "${s.direct.sentence.slice(0, 120)}"`)
  else out.push('No clear direct answer sentence found by keyword rules')
  if (s.backgroundShare > 0.2) out.push(`Background before the direct answer: ~${Math.round(s.backgroundShare * 100)}% of the answer`)
  out.push(`"we/我们": ${s.we}, "I/我": ${s.i}`)
  out.push(`Numbers or metrics present: ${s.hasMetric ? 'yes' : 'no'}; result words present: ${s.hasResult ? 'yes' : 'no'}`)
  if (s.fillers.length) out.push(`Fillers: ${s.fillers.map((f) => `${f.word}×${f.count}`).join(', ')}`)
  if (s.repeated.length) out.push(`Repeated phrases: ${s.repeated.map((r) => `"${r.phrase}"×${r.count}`).join(', ')}`)
  if (s.relevanceChecked) out.push(`JD keywords mentioned: ${s.relevanceHits.join(', ') || 'none'}`)
  return out
}

export type CompareKey =
  | 'direct_earlier'
  | 'direct_later'
  | 'less_background'
  | 'more_background'
  | 'fewer_repeats'
  | 'more_repeats'
  | 'metric_added'
  | 'metric_dropped'
  | 'result_added'
  | 'result_dropped'
  | 'ownership_clearer'
  | 'ownership_vaguer'
  | 'fewer_fillers'
  | 'role_link_added'

/** Differences between two attempts that the data actually supports. */
export function compareSignals(a: AnswerSignals, b: AnswerSignals): { improved: CompareKey[]; regressed: CompareKey[] } {
  const improved: CompareKey[] = []
  const regressed: CompareKey[] = []
  const ra = a.direct?.ratio ?? 1
  const rb = b.direct?.ratio ?? 1
  if (ra - rb > 0.15) improved.push('direct_earlier')
  else if (rb - ra > 0.15) regressed.push('direct_later')
  if (a.backgroundShare - b.backgroundShare > 0.15) improved.push('less_background')
  else if (b.backgroundShare - a.backgroundShare > 0.15) regressed.push('more_background')
  const rep = (s: AnswerSignals) => s.repeated.reduce((n, r) => n + r.count, 0)
  if (rep(a) > rep(b)) improved.push('fewer_repeats')
  else if (rep(b) > rep(a) && b.repeated.length) regressed.push('more_repeats')
  if (!a.hasMetric && b.hasMetric) improved.push('metric_added')
  if (a.hasMetric && !b.hasMetric) regressed.push('metric_dropped')
  if (!a.hasResult && b.hasResult) improved.push('result_added')
  if (a.hasResult && !b.hasResult) regressed.push('result_dropped')
  if (a.ownershipUnclear && !b.ownershipUnclear) improved.push('ownership_clearer')
  if (!a.ownershipUnclear && b.ownershipUnclear) regressed.push('ownership_vaguer')
  const fill = (s: AnswerSignals) => s.fillers.reduce((n, f) => n + f.count, 0)
  if (a.fillerFlag && fill(b) < fill(a)) improved.push('fewer_fillers')
  if (a.relevanceChecked && !a.relevanceHits.length && b.relevanceHits.length) improved.push('role_link_added')
  return { improved, regressed }
}

/** Role words and JD keywords for the role-connection check ("AI Solutions" → ai, solutions). */
export function roleKeywords(role: string, extra: string[] = []): string[] {
  const parts = role
    .split(/[\s/、,，·|()（）\-–—&]+/)
    .flatMap((p) => (/[\u4e00-\u9fff]/.test(p) ? (p.match(/[a-z]+|[\u4e00-\u9fff]{2,}/gi) ?? []) : [p]))
    .map((p) => p.trim())
    .filter((p) => p.length >= 2 && !STOP_EN.has(p.toLowerCase()) && !/^(intern|senior|junior|lead|manager|specialist|associate|实习生?|高级|资深|专员)$/i.test(p))
  return [...new Set([...parts, ...extra.map((k) => k.trim()).filter(Boolean)])].slice(0, 20)
}
