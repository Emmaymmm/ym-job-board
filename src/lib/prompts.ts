// Prompt text, shared by the local AI server and the "Copy prompt" fallback
// (for pasting into Claude Code or any agent with web access).
import { MARKETS } from './markets'
import type {
  AnalyzeRequest,
  MarketSearch,
  OpportunityAnalyzeRequest,
  PlanRequest,
  RecruiterMessageRequest,
  ReplyLanguage,
  SearchRequest,
  StrategyContext,
} from './schemas'

export const SEARCH_SYSTEM = `You help one job seeker find open roles worth applying to.

Use web search to find postings that are open now, in the job markets listed in the request, and tag each result with its market. Only report a posting if you saw it in your search results or on its page, and give the URL where you saw it — never construct or guess a link. Prefer the candidate's listed sources and company career pages, then reputable job boards. Skip roles that are clearly closed, duplicates, or in the exclusion list.

Follow each market's search strategy: search with its active keywords first, try exploring keywords more sparingly, and skip roles that match its avoid list. Use market-native job titles rather than word-for-word translations. Take the user's recent feedback into account.

Judge fit against the candidate profile honestly: seniority, required skills, location and work-authorization constraints. Mark visa support as unknown unless the posting itself says whether foreign candidates or visa sponsorship are supported — never infer it from company size or type. A shorter list of real, well-matched roles beats a long list of loose ones. Write summaries, reasons and concerns in the language the request asks for; keep company names, job titles and locations as they appear in the posting.`

export const ANALYZE_SYSTEM = `You are a candid career coach reviewing one job against one candidate's profile.

Ground every claim in the profile and the job description: cite the candidate's actual experiences, and do not invent achievements, numbers or skills. When a résumé suggestion depends on something the profile doesn't establish, append "(if true)". Be direct about gaps and whether applying is worthwhile; a realistic "stretch" verdict is more useful than flattery.

Write in the language the request asks for, keeping technical terms and keywords as they appear in the job description.`

const LANGUAGE_NAMES: Record<ReplyLanguage, string> = { en: 'English', zh: 'Simplified Chinese (简体中文)' }
const replyIn = (lang: ReplyLanguage) => `Write all free-text fields in ${LANGUAGE_NAMES[lang] ?? 'English'}.`

function block(tag: string, body: string) {
  return `<${tag}>\n${body.trim() || '(empty)'}\n</${tag}>`
}

const KEYWORD_GUIDE: Record<MarketSearch['keywords'], string> = {
  both: 'Search with both Chinese and English job titles (e.g. 前端开发 / Frontend Engineer, 产品经理 / Product Manager); many postings use only one of them.',
  zh: 'Search with Chinese job titles (e.g. 前端开发, 产品经理, 数据分析).',
  en: 'Search with English job titles.',
}

function marketBlock(m: MarketSearch): string {
  const def = MARKETS[m.market]
  const sources = m.sources.length
    ? m.sources.map((s) => `- ${s.name}${s.url ? `: ${s.url}` : ' (official company career sites)'}`).join('\n')
    : '- Any reputable job board or company career site'
  return `<market id="${m.market}">\n${def.label.en}: ${def.context}\nKeywords: ${KEYWORD_GUIDE[m.keywords]}\n${strategyText(m.strategy)}\nPreferred sources:\n${sources}\n</market>`
}

function strategyText(st: StrategyContext): string {
  const line = (label: string, items: string[]) => `${label}: ${items.length ? items.join(', ') : '(none)'}`
  return [
    line('Target roles', st.targetRoles),
    line('Active keywords', st.active),
    line('Exploring keywords', st.exploring),
    line('Avoid', st.avoid),
    line('Preferred locations', st.locations),
  ].join('\n')
}

/** `fullJd` is for external agents (Copy prompt), so the imported role can be tailored without pasting its JD again. */
export function searchPrompt(req: SearchRequest, fullJd = false): string {
  return [
    block('candidate_profile', req.profile),
    block('instruction', req.instruction),
    ...req.markets.map(marketBlock),
    block('recent_feedback', req.feedback.join('\n')),
    block('exclude', req.exclude.join('\n')),
    `Find up to ${req.limit} currently open roles that fit this candidate${req.markets.length > 1 ? ', spread across the markets above' : ''}. ${replyIn(req.language)}`,
    fullJd
      ? 'For each role, open the posting page and copy its complete job description word for word into "jd" (responsibilities and requirements, in the original language, with line breaks as \\n). If you cannot open the page, leave "jd" empty and say so in "concern". Never write or guess a job description yourself.'
      : 'Leave "jd" empty.',
  ].join('\n\n')
}

export function analyzePrompt(req: AnalyzeRequest): string {
  const { job } = req
  const header = [`Company: ${job.company}`, `Role: ${job.role}`, job.location && `Location: ${job.location}`, job.link && `Posting: ${job.link}`]
    .filter(Boolean)
    .join('\n')
  const jdNote = job.jd.trim()
    ? ''
    : job.link
      ? '\n\nNo job description was pasted — fetch the posting URL above and use it.'
      : '\n\nNo job description is available; base the analysis on the title and company, and say so in the summary.'
  return (
    [block('candidate_profile', req.profile), block('job', header), block('job_description', job.jd)].join('\n\n') +
    jdNote +
    `\n\n${replyIn(req.language)}`
  )
}

export const PLAN_SYSTEM = `You are a job-search agent's planner. Turn the user's instruction into a structured plan: which market, target roles, locations, sources, role characteristics to look for or avoid, and related keywords worth proposing.

Propose keywords that recruiters in that market actually use. For China, include Chinese titles alongside English ones where both are common (for example "AI Product" relates to AI产品经理, AI产品运营, AI解决方案, AI实施, Solutions Engineer, FDE); for International (outside mainland China), use English titles. Do not translate word for word. Only propose keywords; the user decides which to use. Base everything on the instruction, the current strategy and the candidate profile — do not invent preferences.`

export function planPrompt(req: PlanRequest): string {
  const strategies = (Object.entries(req.strategy) as Array<[string, StrategyContext]>).map(
    ([m, st]) => `<strategy market="${m}">\n${strategyText(st)}\n</strategy>`,
  )
  return [
    block('candidate_profile', req.profile),
    `Current market: ${req.market === 'both' ? 'China and International' : MARKETS[req.market].label.en}`,
    ...strategies,
    block('instruction', req.instruction),
    replyIn(req.language).replace('free-text fields', 'the summary and reasons'),
  ].join('\n\n')
}

export const OPPORTUNITY_SYSTEM = `You analyse one job opportunity against one candidate's profile, which is the only source of truth about the candidate.

Use only facts the profile states: quote or closely paraphrase them, and never invent experience, numbers or skills. Sort requirements into strong matches, partial matches and gaps. List as unknown anything important that neither the job description nor the profile settles. For visa or foreign-candidate support, answer likely_supported or likely_not_supported only when the job description says so, and quote that wording; otherwise unknown. Do not rewrite the candidate's résumé — only point to which background and stories are most relevant.`

export function opportunityPrompt(req: OpportunityAnalyzeRequest): string {
  const o = req.opportunity
  const header = [`Title: ${o.title}`, `Company: ${o.company}`, `Market: ${MARKETS[o.market].label.en}`, o.location && `Location: ${o.location}`, o.sourceUrl && `Posting: ${o.sourceUrl}`]
    .filter(Boolean)
    .join('\n')
  const jdNote = o.jd.trim() ? '' : o.sourceUrl ? '\n\nNo job description was pasted — fetch the posting URL above and use it.' : '\n\nNo job description is available; say so in the role summary and keep the analysis tentative.'
  return [block('candidate_profile', req.profile), `<search_strategy>\n${strategyText(req.strategy)}\n</search_strategy>`, block('job', header), block('job_description', o.jd)].join('\n\n') + jdNote + `\n\n${replyIn(req.language)}`
}

export const MESSAGE_SYSTEM = `You draft the first message a job seeker sends to a recruiter about one role.

Make it specific: mention the role, and the one or two experiences from the candidate's profile that best match it. Never invent facts that are not in the profile. Polite, confident and brief; no flattery, emoji or markdown. Write only the message itself.`

const MESSAGE_STYLE: Record<RecruiterMessageRequest['market'], string> = {
  cn: 'This is a BOSS直聘 greeting (打招呼). Write it in Simplified Chinese, 2–4 sentences, under 120 characters, ending with a request to send a résumé or talk further.',
  my: 'This is a LinkedIn message to a recruiter outside mainland China (e.g. Malaysia, Singapore). Write it in English, under 90 words, ending with a request for a short call or the next step.',
}

export function messagePrompt(req: RecruiterMessageRequest): string {
  const { job } = req
  const header = [`Company: ${job.company}`, `Role: ${job.role}`, job.location && `Location: ${job.location}`].filter(Boolean).join('\n')
  return [block('candidate_profile', req.profile), block('job', header), block('job_description', job.jd), MESSAGE_STYLE[req.market]].join('\n\n')
}

/** A self-contained prompt for an external agent; it must answer with JSON. */
export function agentPrompt(system: string, user: string, schema: object): string {
  return `${system}\n\n${user}\n\nReply with only a JSON object (no prose, no code fences) matching this JSON Schema:\n${JSON.stringify(schema, null, 2)}`
}
