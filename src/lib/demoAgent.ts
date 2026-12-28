// Demo Job Agent: deterministic rules standing in for AI when no API key is
// configured. It only reads the text it is given — it never searches anything —
// and every result it produces is labelled "demo" in the UI.
import type { Market } from './markets'
import { markdownToProfile } from './profile'
import type { MatchAnalysis } from './opportunities'
import type { AgentPlan, OpportunityAnalyzeRequest, PlanRequest, SourceKind, VisaState } from './schemas'

interface RoleRule {
  match: RegExp
  name: string
  related: Record<Market, Array<{ text: string; bucket: 'active' | 'exploring' }>>
}

/** Market-native related titles — not word-for-word translations. */
const ROLES: RoleRule[] = [
  {
    match: /ai\s*product|ai\s*产品|ai产品/i,
    name: 'AI Product',
    related: {
      cn: [
        { text: 'AI产品经理', bucket: 'active' },
        { text: 'AI Product', bucket: 'active' },
        { text: 'AI产品运营', bucket: 'exploring' },
        { text: 'AI解决方案', bucket: 'exploring' },
        { text: 'AI实施', bucket: 'exploring' },
        { text: 'Solutions Engineer', bucket: 'exploring' },
        { text: 'FDE', bucket: 'exploring' },
      ],
      my: [
        { text: 'AI Product', bucket: 'active' },
        { text: 'AI Product Operations', bucket: 'exploring' },
        { text: 'AI Solutions', bucket: 'exploring' },
        { text: 'Forward Deployed Engineer', bucket: 'exploring' },
        { text: 'Solutions Engineer', bucket: 'exploring' },
        { text: 'Implementation Consultant', bucket: 'exploring' },
        { text: 'Customer Engineer', bucket: 'exploring' },
        { text: 'AI Deployment', bucket: 'exploring' },
        { text: 'Product Solutions', bucket: 'exploring' },
        { text: 'AI Consultant', bucket: 'exploring' },
      ],
    },
  },
  {
    match: /\bfde\b|forward[\s-]*deployed/i,
    name: 'FDE',
    related: {
      cn: [
        { text: 'FDE', bucket: 'active' },
        { text: 'Forward Deployed Engineer', bucket: 'active' },
        { text: 'AI解决方案工程师', bucket: 'exploring' },
        { text: 'Solutions Engineer', bucket: 'exploring' },
        { text: 'AI实施工程师', bucket: 'exploring' },
      ],
      my: [
        { text: 'Forward Deployed Engineer', bucket: 'active' },
        { text: 'Solutions Engineer', bucket: 'exploring' },
        { text: 'Customer Engineer', bucket: 'exploring' },
        { text: 'AI Deployment Engineer', bucket: 'exploring' },
      ],
    },
  },
  {
    match: /ai\s*solutions?|解决方案/i,
    name: 'AI Solutions',
    related: {
      cn: [
        { text: 'AI解决方案', bucket: 'active' },
        { text: 'AI实施', bucket: 'exploring' },
        { text: 'AI顾问', bucket: 'exploring' },
        { text: 'Solutions Engineer', bucket: 'exploring' },
        { text: 'Customer Engineer', bucket: 'exploring' },
      ],
      my: [
        { text: 'AI Solutions', bucket: 'active' },
        { text: 'Solutions Consultant', bucket: 'exploring' },
        { text: 'Implementation Consultant', bucket: 'exploring' },
        { text: 'Solutions Engineer', bucket: 'exploring' },
      ],
    },
  },
  {
    match: /implementation|实施/i,
    name: 'Implementation',
    related: {
      cn: [
        { text: 'AI实施', bucket: 'active' },
        { text: '实施顾问', bucket: 'exploring' },
        { text: 'Implementation Consultant', bucket: 'exploring' },
      ],
      my: [
        { text: 'Implementation Consultant', bucket: 'active' },
        { text: 'Implementation Specialist', bucket: 'exploring' },
        { text: 'Customer Success Engineer', bucket: 'exploring' },
      ],
    },
  },
  {
    match: /solutions?\s*engineer|customer\s*engineer/i,
    name: 'Solutions Engineer',
    related: {
      cn: [
        { text: 'Solutions Engineer', bucket: 'active' },
        { text: '解决方案工程师', bucket: 'active' },
        { text: '售前工程师', bucket: 'exploring' },
      ],
      my: [
        { text: 'Solutions Engineer', bucket: 'active' },
        { text: 'Customer Engineer', bucket: 'exploring' },
        { text: 'Sales Engineer', bucket: 'exploring' },
      ],
    },
  },
]

const CITIES: Array<{ match: RegExp; name: string; market: Market }> = [
  { match: /shanghai|上海/i, name: 'Shanghai', market: 'cn' },
  { match: /beijing|北京/i, name: 'Beijing', market: 'cn' },
  { match: /shenzhen|深圳/i, name: 'Shenzhen', market: 'cn' },
  { match: /hangzhou|杭州/i, name: 'Hangzhou', market: 'cn' },
  { match: /guangzhou|广州/i, name: 'Guangzhou', market: 'cn' },
  { match: /kuala\s*lumpur|\bkl\b|吉隆坡/i, name: 'Kuala Lumpur', market: 'my' },
  { match: /penang|槟城/i, name: 'Penang', market: 'my' },
  { match: /cyberjaya/i, name: 'Cyberjaya', market: 'my' },
  { match: /petaling\s*jaya|\bpj\b/i, name: 'Petaling Jaya', market: 'my' },
  { match: /johor/i, name: 'Johor Bahru', market: 'my' },
]

const SOURCES: Array<{ match: RegExp; kind: SourceKind }> = [
  { match: /boss|直聘/i, kind: 'boss' },
  { match: /linkedin|领英/i, kind: 'linkedin' },
  { match: /jobstreet/i, kind: 'jobstreet' },
  { match: /hiredly/i, kind: 'hiredly' },
  { match: /xiaohongshu|小红书/i, kind: 'xiaohongshu' },
  { match: /career\s*pages?|company\s*(site|website)s?|官网/i, kind: 'official' },
]

const TRAITS: Array<{ match: RegExp; text: string }> = [
  { match: /client[\s-]*facing|customer[\s-]*facing|面向客户|对客/i, text: 'client-facing' },
  { match: /remote|远程/i, text: 'remote' },
  { match: /recent|latest|new(est)?\s+roles|最新/i, text: 'recently posted' },
]

function exclusions(text: string): string[] {
  const out: string[] = []
  const re = /(?:but\s+not|not|no|exclude|excluding|without|avoid|不要|排除|不是|非)\s*([^,.;，。！!？?]+)/gi
  for (const m of text.matchAll(re)) {
    const phrase = m[1].trim().replace(/\s+(roles?|jobs?)$/i, '')
    if (phrase && phrase.length < 40) out.push(phrase)
  }
  return out
}

export function interpretDemo(req: PlanRequest): AgentPlan {
  const text = req.instruction
  const cities = CITIES.filter((c) => c.match.test(text))
  const saysMy = /malaysia|马来/i.test(text) || cities.some((c) => c.market === 'my')
  const saysCn = /china|中国|大陆/i.test(text) || cities.some((c) => c.market === 'cn')
  const market: AgentPlan['market'] = /both|all markets|两国|两个市场/i.test(text) || (saysCn && saysMy) ? 'both' : saysMy ? 'my' : saysCn ? 'cn' : 'unchanged'
  const target: Market[] = market === 'both' ? ['cn', 'my'] : market === 'unchanged' ? (req.market === 'both' ? ['cn', 'my'] : [req.market]) : [market]

  const roles = ROLES.filter((r) => r.match.test(text))
  const wantsExpansion = /expand|more keywords|related|broaden|扩展|相关/i.test(text)
  // With no role named, "expand" works from the current active keywords.
  const basis = roles.length ? roles : wantsExpansion ? ROLES.filter((r) => target.some((m) => (req.strategy[m]?.active ?? []).some((k) => r.match.test(k)))) : []
  const suggestions = target.flatMap((m) =>
    basis.flatMap((r) => r.related[m].map((k) => ({ ...k, reason: `${r.name} · ${m === 'cn' ? 'China' : 'Southeast Asia'}` }))),
  )
  const seen = new Set<string>()
  const keywordSuggestions = suggestions.filter((s) => !seen.has(s.text.toLowerCase()) && seen.add(s.text.toLowerCase()))

  const exclude = exclusions(text)
  const plan: AgentPlan = {
    market,
    targetRoles: roles.map((r) => r.name),
    locations: cities.map((c) => c.name),
    sources: [...new Set(SOURCES.filter((s) => s.match.test(text)).map((s) => s.kind))],
    include: TRAITS.filter((t) => t.match.test(text)).map((t) => t.text),
    exclude,
    keywordSuggestions,
    wantsSearch: /find|search|look for|show me|搜索|找|看看/i.test(text),
    summary: '',
  }
  const parts = [
    plan.targetRoles.length && `roles: ${plan.targetRoles.join(', ')}`,
    plan.locations.length && `locations: ${plan.locations.join(', ')}`,
    plan.sources.length && `sources: ${plan.sources.join(', ')}`,
    plan.include.length && `looking for: ${plan.include.join(', ')}`,
    plan.exclude.length && `avoid: ${plan.exclude.join(', ')}`,
    plan.keywordSuggestions.length && `${plan.keywordSuggestions.length} related keywords to review`,
  ].filter(Boolean)
  plan.summary = parts.length ? `Recognised ${parts.join('; ')}.` : 'The demo rules did not recognise a role, place or source in this instruction.'
  return plan
}

// --- Opportunity analysis ----------------------------------------------------

export const VOCAB = [
  'AI', 'LLM', 'GenAI', 'machine learning', 'Python', 'SQL', 'React', 'TypeScript', 'data analysis', 'analytics', 'product management',
  'operations', 'stakeholder', 'client-facing', 'customer', 'consulting', 'implementation', 'solutions', 'project management', 'SaaS', 'B2B',
  'English', 'Mandarin', 'Malay', 'cross-functional', 'Southeast Asia', 'SEA',
  '产品', '运营', '数据分析', '项目管理', '客户', '实施', '解决方案', '沟通', '英语', '普通话', '跨部门', '大模型', '人工智能',
]

export const has = (hay: string, needle: string) => (/^\p{ASCII}+$/u.test(needle) ? new RegExp(`\\b${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(hay) : hay.includes(needle))

const VISA_POSITIVE = /(welcome|open to|accept|consider)s?\s.{0,20}(foreign|international|overseas)\s*(candidates|applicants)?|visa sponsorship\s*(is\s*)?(available|provided|offered)|will sponsor|欢迎.{0,8}(外籍|外国|留学生)|接受外籍|可提供(工作)?签证|协助办理(工作)?签证/i
const VISA_NEGATIVE = /(no|not|unable to|cannot)\s+(offer\s+|provide\s+)?(visa\s+)?sponsor|only\s+.{0,15}citizens|不接受外籍|仅限中国籍|限中国国籍|需中国国籍/i

export function visaFromText(jd: string): { visa: VisaState; evidence: string } {
  const neg = jd.match(VISA_NEGATIVE)
  if (neg) return { visa: 'likely_not_supported', evidence: neg[0] }
  const pos = jd.match(VISA_POSITIVE)
  if (pos) return { visa: 'likely_supported', evidence: pos[0] }
  return { visa: 'unknown', evidence: '' }
}

export function analyzeDemo(req: OpportunityAnalyzeRequest): MatchAnalysis {
  const jd = req.opportunity.jd
  const profile = markdownToProfile(req.profile)
  const profileText = Object.values(profile).filter((v) => typeof v === 'string').join('\n')
  const terms = [...new Set([...VOCAB, ...req.strategy.active, ...req.strategy.targetRoles])]
  const inJd = terms.filter((t) => has(jd, t))
  const strongTerms = inJd.filter((t) => has(profileText, t))
  const gapTerms = inJd.filter((t) => !has(profileText, t))
  const avoidHits = req.strategy.avoid.filter((t) => has(jd, t))
  const lines = (s: string) => s.split('\n').map((l) => l.replace(/^[-*#\s]+/, '').trim()).filter(Boolean)
  const factLines = lines(profileText).filter((l) => strongTerms.some((t) => has(l, t)))
  const projectLines = lines(profile.projects).filter((l) => strongTerms.some((t) => has(l, t)))
  const visa = req.opportunity.market === 'cn' ? visaFromText(jd) : { visa: 'unknown' as VisaState, evidence: '' }

  const unknowns = [
    !jd.trim() && 'No job description pasted — add it to analyse requirements.',
    req.opportunity.market === 'cn' && visa.visa === 'unknown' && 'Visa / foreign-candidate support is not stated.',
    !req.opportunity.location && 'Location not stated.',
  ].filter((x): x is string => !!x)

  return {
    roleSummary: jd.trim() ? `Demo summary: the posting mentions ${inJd.slice(0, 6).join(', ') || 'no terms from the demo vocabulary'}.` : 'No job description available.',
    fitEstimate: 0, // the demo never produces a score
    strong: strongTerms.slice(0, 5).map((t) => `“${t}” appears in the JD and in your profile`),
    partial: [],
    gaps: [...gapTerms.slice(0, 4).map((t) => `“${t}” appears in the JD but not in your profile`), ...avoidHits.map((t) => `Mentions “${t}”, which is on your Avoid list`)],
    unknowns,
    careerFacts: factLines.slice(0, 3),
    projects: projectLines.slice(0, 3),
    resumeTrack: '',
    stories: [],
    visa: visa.visa,
    visaEvidence: visa.evidence,
    analyzedAt: Date.now(),
    engine: 'demo',
  }
}
