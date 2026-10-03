// Demo mode for Interview Intelligence: conservative, literal rules. Keyword
// matching, templates and measured answer signals only — no claim of semantic
// understanding. Every output says it comes from demo rules.
import { analyzeAnswer, detectLang, mentions, roleKeywords, sentences, type AnswerSignals, type QuestionKind } from './answerSignals'
import { overlap } from './careerFacts'
import { PLAYBOOK_RULE } from './learnings'
import { familyOf, guessCategory } from './questions'
import { looksLikeQuestion } from './transcripts'
import {
  ISSUE_KEYS,
  type DeepDiveRequest,
  type ExtractQuestionsRequest,
  type GamePlanRequest,
  type GamePlanResult,
  type ImprovedAnswerRequest,
  type InterviewerQuestionsRequest,
  type InterviewReviewRequest,
  type InterviewReviewResult,
  type IssueKey,
  type LikelyQuestionsRequest,
  type OptimizeAnswerRequest,
  type PatternRequest,
  type PracticeReviewRequest,
  type PracticeReviewResult,
  type QuestionCategoryId,
  type ReplyLanguage,
  type StorySuggestRequest,
  type StoryVersionRequest,
} from './schemas'

type L = ReplyLanguage
const pick = (l: L, en: string, zh: string) => (l === 'zh' ? zh : en)

// --- Shared helpers ---------------------------------------------------------

/** "[id] title — summary (tags)" → parts. */
function parseStoryLine(line: string): { id: string; title: string; text: string; tags: string[] } {
  const m = /^\[([^\]]+)\]\s*(.*)$/.exec(line)
  const rest = m ? m[2] : line
  const tags = /\(([^)]*)\)\s*$/.exec(rest)?.[1].split(/,\s*/).filter(Boolean) ?? []
  return { id: m ? m[1] : '', title: rest.split(' — ')[0].replace(/\s*\([^)]*\)\s*$/, ''), text: rest, tags }
}

const STOP = new Set('the and for with you your our are will this that from have has into about able work team role years experience strong ability skills including such using across within other they their what more who job good well must nice plus'.split(' '))
const CN_TERMS = ['运营', '产品', '数据', '客户', '项目', '跨部门', '沟通', '协调', '东南亚', '增长', '用户', '分析', '大模型', '解决方案', '交付', '实施', '商家', '电商', '海外', '策略', '需求', '落地', '自动化', '流程']

/** Literal JD terms: repeated English words and known Chinese domain terms. */
function jdTerms(jd: string): string[] {
  const counts = new Map<string, number>()
  for (const w of jd.toLowerCase().match(/[a-z][a-z+#.-]{2,}/g) ?? []) if (!STOP.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1)
  const en = [...counts.entries()].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).map(([w]) => w).slice(0, 10)
  const zh = CN_TERMS.filter((t) => jd.includes(t))
  for (const t of ['AI', 'SQL', 'API', 'LLM', 'SEA', 'GMV', 'FDE']) if (new RegExp(`\\b${t}\\b`).test(jd) && !en.includes(t.toLowerCase())) en.push(t)
  return [...zh, ...en].slice(0, 14)
}

/** Literal matches. Latin terms need word boundaries ("AI" must not match "Thailand"). */
const hitsIn = (terms: string[], text: string) => terms.filter((t) => mentions(text, t))

const TYPE_LABEL: Record<string, { en: string; zh: string }> = {
  recruiter: { en: 'recruiter screen', zh: 'HR 初筛' },
  hiring_manager: { en: 'hiring manager interview', zh: '业务主管面' },
  behavioral: { en: 'behavioural interview', zh: '行为面试' },
  product: { en: 'product interview', zh: '产品面试' },
  technical: { en: 'technical interview', zh: '技术面试' },
  case: { en: 'case interview', zh: '案例面试' },
  panel: { en: 'panel interview', zh: '群面 / 多人面' },
  final: { en: 'final round', zh: '终面' },
  other: { en: 'interview', zh: '面试' },
}

const TESTING: Record<string, { en: string[]; zh: string[] }> = {
  recruiter: { en: ['Likely: basic fit, motivation and logistics (salary, start date, location)', 'Possibly: how clearly you summarise your background'], zh: ['很可能：基本匹配度、动机和实际条件（薪资、到岗时间、地点）', '可能：能否清楚地概括自己的背景'] },
  hiring_manager: { en: ['Likely: whether your experience maps to the core responsibilities', 'Possibly: how you work with stakeholders and own outcomes'], zh: ['很可能：你的经历能否对应岗位核心职责', '可能：你如何与相关方协作、如何对结果负责'] },
  behavioral: { en: ['Likely: specific past behaviour — ownership, collaboration, handling difficulty'], zh: ['很可能：过去的具体行为——担当、协作、应对困难'] },
  product: { en: ['Likely: product thinking — users, problems, prioritisation, metrics'], zh: ['很可能：产品思维——用户、问题、优先级、指标'] },
  technical: { en: ['Likely: depth on the technical parts of your projects and how you reason'], zh: ['很可能：项目中技术部分的深度，以及你的思考方式'] },
  case: { en: ['Likely: structuring an unfamiliar problem and communicating your reasoning'], zh: ['很可能：拆解陌生问题并清楚表达思路'] },
  panel: { en: ['Likely: a mix of motivation, experience and collaboration from several viewpoints'], zh: ['很可能：多位面试官从不同角度考察动机、经历和协作'] },
  final: { en: ['Likely: motivation, long-term fit and how you would start in the role'], zh: ['很可能：动机、长期匹配度，以及入职后如何开展工作'] },
  other: { en: ['Possibly: your background, motivation and most relevant experience'], zh: ['可能：背景、动机和最相关的经历'] },
}

const Q_TEMPLATES: Record<string, Array<{ en: string; zh: string; category: QuestionCategoryId }>> = {
  recruiter: [
    { en: 'Tell me about yourself', zh: '请做一下自我介绍', category: 'personal' },
    { en: 'Why are you interested in {company}?', zh: '为什么想加入{company}？', category: 'company' },
    { en: 'Why this role?', zh: '为什么选择这个岗位？', category: 'role' },
    { en: 'What are your salary expectations?', zh: '你的期望薪资是多少？', category: 'personal' },
  ],
  hiring_manager: [
    { en: 'Tell me about yourself', zh: '请做一下自我介绍', category: 'personal' },
    { en: 'Walk me through the project most relevant to this role', zh: '介绍一个和这个岗位最相关的项目', category: 'experience' },
    { en: 'Tell me about a time you handled conflicting stakeholder needs', zh: '讲一次你处理多方需求冲突的经历', category: 'behavioral' },
    { en: 'Why this role?', zh: '为什么选择这个岗位？', category: 'role' },
  ],
  behavioral: [
    { en: 'Tell me about a time you faced a difficult problem', zh: '讲一次你遇到困难问题的经历', category: 'behavioral' },
    { en: 'Tell me about a time you influenced others without authority', zh: '讲一次你在没有职权的情况下推动他人的经历', category: 'behavioral' },
    { en: 'Tell me about a mistake and what you learned', zh: '讲一次失误以及你学到了什么', category: 'behavioral' },
  ],
  product: [
    { en: 'Tell me about a product or feature you improved', zh: '讲一个你改进过的产品或功能', category: 'product' },
    { en: 'How would you measure success for this product?', zh: '你会如何衡量这个产品是否成功？', category: 'product' },
    { en: 'How do you prioritise competing requests?', zh: '你如何给多个需求排优先级？', category: 'product' },
  ],
  technical: [
    { en: 'Walk me through the technical side of a project you built', zh: '讲讲你做过的项目里的技术部分', category: 'technical' },
    { en: 'How would you explain this system to a non-technical client?', zh: '你会如何向非技术背景的客户解释这个系统？', category: 'fde' },
  ],
  case: [
    { en: 'How would you approach a client problem you have not seen before?', zh: '遇到一个从没见过的客户问题，你会怎么着手？', category: 'case' },
    { en: 'Structure a solution for this business problem', zh: '为这个业务问题设计一个解决思路', category: 'case' },
  ],
  panel: [
    { en: 'Tell me about yourself', zh: '请做一下自我介绍', category: 'personal' },
    { en: 'Tell me about a cross-functional project', zh: '讲一个跨团队协作的项目', category: 'behavioral' },
  ],
  final: [
    { en: 'Why {company}?', zh: '为什么选择{company}？', category: 'company' },
    { en: 'What would you focus on in your first 90 days?', zh: '入职前 90 天你会重点做什么？', category: 'role' },
    { en: 'Where do you want to grow in the next few years?', zh: '未来几年你希望在哪些方面成长？', category: 'personal' },
  ],
  other: [
    { en: 'Tell me about yourself', zh: '请做一下自我介绍', category: 'personal' },
    { en: 'Why this role?', zh: '为什么选择这个岗位？', category: 'role' },
  ],
}

const ASK: Array<{ en: string; zh: string; category: 'role_expectations' | 'success_metrics' | 'team' | 'challenges' | 'collaboration' | 'priorities' | 'next_steps' }> = [
  { en: 'What would success look like for this {role} role in the first six months?', zh: '这个{role}岗位入职前半年，怎样算做得好？', category: 'success_metrics' },
  { en: 'What are the team’s current priorities, and where would this role contribute first?', zh: '团队目前的重点是什么？这个岗位会先从哪里切入？', category: 'priorities' },
  { en: 'Which teams would this role work with most closely?', zh: '这个岗位平时和哪些团队配合最多？', category: 'collaboration' },
  { en: 'What is the hardest problem the team is working on right now?', zh: '团队目前最难解决的问题是什么？', category: 'challenges' },
  { en: 'How is the team structured, and who would I work with day to day?', zh: '团队是怎样的结构？日常会和谁一起工作？', category: 'team' },
  { en: 'What are the next steps in the process?', zh: '接下来的流程是怎样的？', category: 'next_steps' },
]

const fill = (s: string, vars: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '')

function rankStories(stories: string[], jd: string, l: L) {
  const terms = jdTerms(jd)
  return stories
    .map(parseStoryLine)
    .map((s) => ({ s, hits: hitsIn(terms, s.text), score: overlap(s.text, jd) }))
    .sort((a, b) => b.hits.length - a.hits.length || b.score - a.score)
    .map(({ s, hits }) => ({
      storyId: s.id,
      title: s.title,
      whyRelevant: hits.length
        ? pick(l, `Shares JD terms: ${hits.join(', ')} (literal keyword match).`, `与 JD 字面重合的词：${hits.join('、')}（字面关键词匹配）。`)
        : pick(l, 'No literal keyword overlap with the JD — decide yourself whether it fits.', '与 JD 没有字面重合——是否合适请自己判断。'),
      proves: s.tags.length ? s.tags : hits.slice(0, 3),
      questions: [] as string[],
      _hits: hits.length,
    }))
}

const dropHits = <T extends { _hits: number }>(x: T): Omit<T, '_hits'> => {
  const { _hits, ...rest } = x
  void _hits
  return rest
}

// --- Tasks ---------------------------------------------------------------------

export function demoGamePlan(r: GamePlanRequest): GamePlanResult {
  const l = r.language
  const type = r.interview.type in TYPE_LABEL ? r.interview.type : 'other'
  const vars = { company: r.interview.company || pick(l, 'the company', '公司'), role: r.interview.role || pick(l, 'this', '该') }
  const terms = jdTerms(r.jd)
  const ranked = rankStories(r.stories, r.jd, l)
  const recs = ranked.filter((x) => x._hits > 0).slice(0, 4)
  const chosen = (recs.length ? recs : ranked.slice(0, 2)).map(dropHits)
  const studioQs = r.studioQuestions.map((q) => ({ question: q, category: guessCategory(q), why: pick(l, 'Suggested by Application Studio for this application.', '应用工作台针对这份申请给出的建议。'), storyIds: [] as string[] }))
  const tmplQs = (Q_TEMPLATES[type] ?? Q_TEMPLATES.other)
    .map((q) => ({ question: fill(q[l], vars), category: q.category, why: pick(l, `Common in a ${TYPE_LABEL[type].en} — worth preparing.`, `${TYPE_LABEL[type].zh}中常见，值得准备。`), storyIds: [] as string[] }))
    .filter((q) => !studioQs.some((s) => familyOf(s.question).key === familyOf(q.question).key))
  const likely = [...studioQs, ...tmplQs].slice(0, 8)
  // Only questions that literally share words with the story; none rather than a guess.
  for (const s of chosen) {
    const text = `${s.title} ${s.proves.join(' ')} ${r.stories.find((l) => l.startsWith(`[${s.storyId}]`)) ?? ''}`
    s.questions = likely.filter((q) => (q.category === 'behavioral' || q.category === 'experience') && overlap(q.question.replace(/\b(tell|me|about|time|you|your|walk|through|the|this|to|a)\b/gi, ''), text) > 0).slice(0, 2).map((q) => q.question)
  }
  const priorities = r.jdNotes.filter((n) => /^(Priority|Must have|重点|必备)/i.test(n)).map((n) => n.replace(/^[^:：]+[:：]\s*/, ''))
  const gaps = r.jdNotes.filter((n) => /^(Gap|差距)/i.test(n)).map((n) => n.replace(/^[^:：]+[:：]\s*/, ''))
  return {
    testing: (TESTING[type] ?? TESTING.other)[l],
    focusAreas: (priorities.length ? priorities.slice(0, 4) : terms.slice(0, 4)).map((area) => ({
      area,
      why: priorities.length ? pick(l, 'Listed in the JD analysis.', '来自 JD 分析。') : pick(l, 'Appears repeatedly in the JD (literal match).', '在 JD 中多次出现（字面匹配）。'),
    })),
    preparationPriorities: [
      ...(chosen[0] ? [pick(l, `Prepare the “${chosen[0].title}” story at 60 seconds`, `准备「${chosen[0].title}」故事的 60 秒版本`)] : [pick(l, 'Add your strongest experiences to the Story Bank', '把最有代表性的经历加入故事库')]),
      pick(l, `Practise “${likely[0]?.question ?? 'Tell me about yourself'}” for this role`, `针对这个岗位练习「${likely[0]?.question ?? '自我介绍'}」`),
      ...gaps.slice(0, 1).map((g) => pick(l, `Prepare an honest answer on: ${g}`, `准备如何坦诚说明：${g}`)),
      pick(l, 'Prepare two questions to ask the interviewer', '准备两个向面试官提问的问题'),
    ],
    recommendedStories: chosen,
    potentialWeakSpots: gaps.map((g) => ({ topic: g, howToPrepare: pick(l, 'Explain what you have done that is closest, and how you would close the gap.', '说明你做过的最接近的事，以及打算如何补上。') })),
    likelyQuestions: likely,
    questionsToAsk: ASK.slice(0, 4).map((q) => ({ question: fill(q[l], vars), category: q.category })),
    avoidOverExplaining:
      type === 'recruiter'
        ? [pick(l, 'Deep technical or project detail — keep it high level unless asked', '技术或项目细节——除非被问到，保持概括')]
        : [pick(l, 'Long background before your main point (education, early jobs)', '在重点之前铺垫太长的背景（教育、早期经历）'), pick(l, `Experiences unrelated to ${vars.role}`, `和${vars.role}岗位无关的经历`)],
  }
}

export function demoSuggestStories(r: StorySuggestRequest) {
  const ranked = rankStories(r.stories, r.jd, r.language)
  return { recommendations: ranked.slice(0, 4).map(dropHits) }
}

export function demoLikelyQuestions(r: LikelyQuestionsRequest) {
  const l = r.language
  const type = r.interview.type in Q_TEMPLATES ? r.interview.type : 'other'
  const vars = { company: r.interview.company, role: r.interview.role }
  const existing = new Set(r.existing.map((q) => familyOf(q).key))
  const all = [...Q_TEMPLATES[type], ...Q_TEMPLATES.other, ...Q_TEMPLATES.behavioral]
  const out = all
    .map((q) => ({ question: fill(q[l], vars), category: q.category, why: pick(l, `Common in a ${TYPE_LABEL[type].en} (template — demo mode).`, `${TYPE_LABEL[type].zh}中常见（模板，演示模式）。`), storyIds: [] as string[] }))
    .filter((q) => {
      const k = familyOf(q.question).key
      if (existing.has(k)) return false
      existing.add(k)
      return true
    })
  return { questions: out.slice(0, 6) }
}

export function demoInterviewerQuestions(r: InterviewerQuestionsRequest) {
  return { questions: ASK.map((q) => ({ question: fill(q[r.language], { company: r.interview.company, role: r.interview.role }), category: q.category })) }
}

const ACTION = /\b(led|coordinat\w*|built|launched|managed|owned|designed|negotiat\w*|trained|ran|created|drove|organi[sz]ed|handled|onboarded)\b|负责|主导|协调|搭建|推动|上线|对接|带领|设计|培训|组织/i

export function demoDeepDive(r: DeepDiveRequest) {
  const l = r.language
  const answered = r.notes.filter((n) => n.answer.trim())
  const all = answered.map((n) => n.answer).join(' ')
  const possibleFacts: Array<{ text: string; category: 'achievement' | 'experience'; subject: string; quote: string }> = []
  for (const n of answered)
    for (const s of sentences(n.answer)) {
      // Personal claims only: a "we" sentence without "I" describes the team, not a fact about the user.
      const teamOnly = /^(we|our)\b|^我们/i.test(s) && !/\b(I|my)\b|我(?!们)/.test(s)
      const isClaim = (/\d/.test(s) || ACTION.test(s)) && !teamOnly
      const known = r.facts.some((line) => {
        const f = line.replace(/^\[[^\]]+\]\s*\([^)]*\)\s*/, '')
        return overlap(s, f) >= 0.5 || overlap(f, s) >= 0.6
      })
      if (isClaim && !known && s.length >= 8 && !possibleFacts.some((p) => p.quote === s)) possibleFacts.push({ text: s.replace(/^(and|so|then|然后|所以)\s*/i, ''), category: /\d/.test(s) ? 'achievement' : 'experience', subject: r.story.title, quote: s })
    }
  const sig = analyzeAnswer({ question: '', answer: all })
  const followUps: string[] = []
  if (sig.ownershipUnclear) followUps.push(pick(l, 'You often say “we”. What did you personally own or decide?', '你经常说「我们」。哪些部分是你个人负责或决定的？'))
  const ev = r.notes.find((n) => n.step === 'evidence' || n.step === 'change')
  if (answered.length && !/\d/.test(`${ev?.answer ?? ''} ${r.notes.find((n) => n.step === 'change')?.answer ?? ''}`)) followUps.push(pick(l, 'Is there any number or concrete evidence of what changed? Only if you know it.', '有没有能说明变化的数字或具体证据？只写你确定的。'))
  if (!r.notes.find((n) => n.step === 'decision')?.answer.trim()) followUps.push(pick(l, 'What was one decision you made yourself, and why?', '有哪个决定是你自己做的？为什么这样决定？'))
  const missing = r.notes.filter((n) => !n.answer.trim()).map((n) => n.prompt)
  return { followUps: followUps.slice(0, 3), possibleFacts: possibleFacts.slice(0, 5), missing: missing.slice(0, 5) }
}

const DEPTH_STEPS: Record<StoryVersionRequest['depth'], string[]> = {
  '30s': ['problem', 'responsibility', 'change'],
  '60s': ['context', 'responsibility', 'steps', 'change'],
  '90s': ['context', 'problem', 'decision', 'reasoning', 'steps', 'change', 'learned'],
  '2min': ['context', 'problem', 'why', 'stakeholders', 'options', 'decision', 'reasoning', 'steps', 'difficulty', 'change', 'evidence', 'learned'],
  deep: [],
}

export function demoStoryVersion(r: StoryVersionRequest) {
  const l = r.language
  const by = new Map(r.notes.filter((n) => n.answer.trim()).map((n) => [n.step, n]))
  const first = (s: string) => sentences(s)[0] ?? s
  let text: string
  if (r.depth === 'deep') {
    text = r.notes.filter((n) => n.answer.trim()).map((n) => `${n.prompt}\n${n.answer.trim()}`).join('\n\n')
  } else {
    const steps = DEPTH_STEPS[r.depth]
    const short = r.depth === '30s' || r.depth === '60s'
    text = steps
      .map((k) => by.get(k))
      .filter((n): n is NonNullable<typeof n> => !!n)
      .map((n) => (short || n.step === 'context' ? first(n.answer) : n.answer.trim()))
      .join(l === 'zh' ? '' : ' ')
  }
  const sameLang = !text || detectLang(text) === l
  return {
    text,
    notes: [
      pick(l, `Demo: assembled from your Deep Dive notes for a ${r.depth} telling — edit before confirming.`, `演示：按 ${r.depth} 的讲法，从你的深挖笔记中挑选组合而成——确认前请修改。`),
      sameLang ? '' : pick(l, 'Demo mode cannot rewrite across languages; your notes are used as written.', '演示模式无法跨语言改写，已按笔记原文使用。'),
    ]
      .filter(Boolean)
      .join(' '),
  }
}

const FILLER_STRIP = /\b(um+|uh+|erm)\b,?\s*|[嗯呃]+[，,]?/gi

/** Move the direct sentence first, drop fillers and exact repeats. Same words otherwise. */
function restructure(text: string, s: AnswerSignals): { text: string; moved: boolean; deduped: number } {
  const zh = s.lang === 'zh'
  const sents = sentences(text.replace(FILLER_STRIP, ''))
  const seen = new Set<string>()
  const unique = sents.filter((x) => {
    const k = x.toLowerCase().replace(/\W+/g, '')
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
  let moved = false
  if (s.direct?.late) {
    const i = unique.findIndex((x) => x.includes(s.direct!.sentence.slice(0, 20)))
    if (i > 0) {
      unique.unshift(...unique.splice(i, 1))
      moved = true
    }
  }
  return { text: unique.join(zh ? '' : ' '), moved, deduped: sents.length - unique.length }
}

export function demoOptimizeAnswer(r: OptimizeAnswerRequest) {
  const l = r.language
  const s = analyzeAnswer({ question: r.question, answer: r.text, keywords: r.job ? roleKeywords(r.job.title) : [] })
  // Without a question there is nothing to answer "directly" — keep the order.
  const out = restructure(r.text, r.question.trim() ? s : { ...s, direct: null })
  const reasons: Array<{ dimension: 'directness' | 'repetition' | 'ownership' | 'evidence' | 'result' | 'length' | 'structure'; note: string }> = []
  if (out.moved) reasons.push({ dimension: 'directness', note: pick(l, 'Moved the sentence that answers the question to the start.', '把直接回答问题的句子移到了开头。') })
  if (out.deduped) reasons.push({ dimension: 'repetition', note: pick(l, `Removed ${out.deduped} repeated sentence(s).`, `删除了 ${out.deduped} 处重复的句子。`) })
  if (s.ownershipUnclear) reasons.push({ dimension: 'ownership', note: pick(l, 'Mostly “we” — say what you personally did (demo rules can’t add it for you).', '多数是「我们」——请补充你个人做了什么（演示规则无法替你补充）。') })
  if (!s.hasMetric) reasons.push({ dimension: 'evidence', note: pick(l, 'No numbers or concrete evidence — add one if you have it.', '没有数字或具体证据——如果有，请补上。') })
  if (!s.hasResult) reasons.push({ dimension: 'result', note: pick(l, 'No clear result — end with what changed.', '没有明确结果——以「带来了什么变化」收尾。') })
  if (s.durationLabel === 'very_long' || s.durationLabel === 'possibly_long') reasons.push({ dimension: 'length', note: pick(l, `About ${s.durationSeconds}s spoken; consider a shorter version.`, `口述约 ${s.durationSeconds} 秒，可以考虑更精简的版本。`) })
  if (!reasons.length) reasons.push({ dimension: 'structure', note: pick(l, 'Demo rules found no structural changes to suggest.', '演示规则没有发现需要调整的结构问题。') })
  return { text: out.text, reasons }
}

const STRUCTURE: Record<QuestionKind, { en: string; zh: string }> = {
  intro: { en: 'Who you are now → 2 most relevant experiences → why this role', zh: '现在的身份 → 两段最相关经历 → 为什么是这个岗位' },
  motivation: { en: 'Direct reason → one piece of evidence from your experience → link to the role', zh: '直接给出原因 → 一个来自经历的证据 → 回扣岗位' },
  behavioral: { en: 'One-line situation → your task → what you did (2–3 steps) → result → what you learned', zh: '一句话情境 → 你的任务 → 你做了什么（2–3 步）→ 结果 → 收获' },
  experience: { en: 'What it was → your role → key decision → result → relevance to this job', zh: '项目是什么 → 你的角色 → 关键决策 → 结果 → 与岗位的关联' },
  technical: { en: 'Short answer → how it works → a real example → trade-offs', zh: '简短结论 → 原理 → 真实例子 → 取舍' },
  short: { en: 'The direct answer, then one sentence of context if needed', zh: '直接回答，必要时补一句说明' },
  other: { en: 'Direct answer → supporting example → link to the role', zh: '直接回答 → 支撑例子 → 回扣岗位' },
}

const pct = (r: number) => `${Math.round(r * 100)}%`
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** Dimension checks from measured signals; shared by practice and interview review. */
function checksFrom(s: AnswerSignals, l: L, role: string) {
  const checks: PracticeReviewResult['checks'] = []
  if (!s.direct) checks.push({ dimension: 'directness', status: 'unclear', note: pick(l, 'Demo rules could not find a sentence that directly answers the question.', '演示规则没有找到直接回答问题的句子。') })
  else if (s.direct.late)
    checks.push({
      dimension: 'directness',
      status: 'improve',
      note: pick(l, `The core answer appears relatively late (${s.direct.seconds != null ? `around ${mmss(s.direct.seconds)}` : `about ${pct(s.direct.ratio)} into the answer`}). Consider leading with it.`, `核心回答出现得比较晚（${s.direct.seconds != null ? `约 ${mmss(s.direct.seconds)}` : `大约在回答的 ${pct(s.direct.ratio)} 处`}）。可以考虑先说这一点。`),
    })
  else checks.push({ dimension: 'directness', status: 'clear', note: pick(l, 'The answer to the question comes early.', '回答较早切入了问题。') })
  const longish = s.durationLabel === 'possibly_long' || s.durationLabel === 'very_long'
  if (s.backgroundShare > 0.35) checks.push({ dimension: 'conciseness', status: 'improve', note: pick(l, `About ${pct(s.backgroundShare)} of the answer is background before the main point.`, `大约 ${pct(s.backgroundShare)} 的内容是重点之前的背景。`) })
  else if (longish) checks.push({ dimension: 'conciseness', status: 'improve', note: pick(l, `About ${s.durationSeconds}s${s.durationEstimated ? ' (estimated)' : ''}; ${s.expected[0]}–${s.expected[1]}s is usually enough for this kind of question.`, `约 ${s.durationSeconds} 秒${s.durationEstimated ? '（估算）' : ''}；这类问题通常 ${s.expected[0]}–${s.expected[1]} 秒足够。`) })
  else checks.push({ dimension: 'conciseness', status: 'clear', note: pick(l, 'Length fits the question.', '长度与问题相符。') })
  checks.push(
    s.ownershipUnclear
      ? { dimension: 'ownership', status: 'improve', note: pick(l, `“We” appears ${s.we} times and “I” ${s.i} times — your personal contribution is unclear.`, `「我们」出现 ${s.we} 次，「我」${s.i} 次——你个人的贡献不够清楚。`) }
      : { dimension: 'ownership', status: 'clear', note: pick(l, 'Your own role is stated.', '说明了你自己的角色。') },
  )
  const story = s.kind === 'behavioral' || s.kind === 'experience'
  if (story || s.hasMetric)
    checks.push(s.hasMetric ? { dimension: 'evidence', status: 'clear', note: pick(l, 'Includes numbers or concrete evidence.', '包含数字或具体证据。') } : { dimension: 'evidence', status: 'improve', note: pick(l, 'No numbers or concrete evidence — add one if you have it. Don’t estimate.', '没有数字或具体证据——如果有请补上，不要估算。') })
  if (story || s.hasResult)
    checks.push(s.hasResult ? { dimension: 'result', status: 'clear', note: pick(l, 'States a result.', '说明了结果。') } : { dimension: 'result', status: 'improve', note: pick(l, 'The result isn’t stated — end with what changed.', '没有说明结果——以「带来了什么变化」收尾。') })
  if (s.relevanceChecked)
    checks.push(
      s.relevanceHits.length
        ? { dimension: 'relevance', status: 'clear', note: pick(l, `Mentions ${s.relevanceHits.slice(0, 3).join(', ')}.`, `提到了 ${s.relevanceHits.slice(0, 3).join('、')}。`) }
        : { dimension: 'relevance', status: 'improve', note: pick(l, `The connection to ${role || 'the role'} is not explicit — consider a bridge sentence.`, `与${role || '岗位'}的联系不够明确——可以加一句过渡。`) },
    )
  checks.push(
    s.repeated.length
      ? { dimension: 'repetition', status: 'improve', note: pick(l, `“${s.repeated[0].phrase}” comes up ${s.repeated[0].count} times — mention it once, then move to action and result.`, `「${s.repeated[0].phrase}」出现了 ${s.repeated[0].count} 次——讲一次即可，然后进入行动和结果。`) }
      : { dimension: 'repetition', status: 'clear', note: pick(l, 'No repeated points found.', '没有发现重复的内容。') },
  )
  const hasDirect = !!s.direct && !s.direct.late
  checks.push(
    hasDirect && (!story || s.hasResult)
      ? { dimension: 'structure', status: 'clear', note: pick(l, 'Clear order: answer first, then support.', '结构清楚：先回答，再支撑。') }
      : { dimension: 'structure', status: 'improve', note: pick(l, `Try: ${STRUCTURE[s.kind].en}.`, `可以试试：${STRUCTURE[s.kind].zh}。`) },
  )
  return checks
}

const ownershipQ = (s: AnswerSignals, l: L) => (s.ownershipUnclear ? pick(l, 'What did you personally own or decide here?', '这里哪些是你个人负责或决定的？') : '')

export function demoReviewPractice(r: PracticeReviewRequest): PracticeReviewResult {
  const l = r.language
  const s = analyzeAnswer({ question: r.question, answer: r.answer, durationSeconds: r.durationSeconds, keywords: r.job ? roleKeywords(r.job.title) : [] })
  const checks = checksFrom(s, l, r.job?.title ?? '')
  const improve = checks.filter((c) => c.status === 'improve').length
  return {
    summary: pick(l, `Demo review from measured signals: ${improve ? `${improve} thing(s) to work on` : 'no structural issues found'}.`, `演示点评（基于测量信号）：${improve ? `有 ${improve} 处可以改进` : '没有发现结构问题'}。`),
    checks,
    directAnswerQuote: s.direct?.sentence ?? '',
    ownershipQuestion: ownershipQ(s, l),
    strongerStructure: STRUCTURE[s.kind][l],
    betterStoryId: '',
    betterStoryWhy: '',
    issues: s.issues,
  }
}

const FOLLOW = /^(and|so|what about|how about|can you (elaborate|go deeper|expand)|could you|tell me more|why did you|具体|那|能不能|再说说|展开|为什么当时|你自己)/i

export function demoExtractQuestions(r: ExtractQuestionsRequest) {
  const out: Array<{ segmentIds: string[]; question: string; canonical: string; category: QuestionCategoryId; isFollowUp: boolean }> = []
  for (const line of r.segments) {
    const m = /^\[([^\]]+)\]\s*(Interviewer|User|Unknown)\s*:\s*(.*)$/i.exec(line)
    if (!m || m[2].toLowerCase() !== 'interviewer' || !looksLikeQuestion(m[3])) continue
    const f = familyOf(m[3])
    out.push({ segmentIds: [m[1]], question: m[3], canonical: f.canonical?.[r.language] ?? m[3], category: f.category ?? guessCategory(m[3]), isFollowUp: out.length > 0 && FOLLOW.test(m[3]) })
  }
  return { questions: out }
}

const ISSUE_TEXT: Record<IssueKey, { en: string; zh: string }> = {
  late_direct_answer: { en: 'the direct answer arrives late', zh: '直接回答出现得晚' },
  long_background: { en: 'long background before the main point', zh: '重点前的背景过长' },
  unclear_ownership: { en: 'personal ownership is unclear', zh: '个人贡献不清楚' },
  missing_evidence: { en: 'no metric or concrete evidence', zh: '缺少数据或具体证据' },
  missing_result: { en: 'no clear result', zh: '没有明确结果' },
  long_answer: { en: 'answer much longer than the question needs', zh: '回答明显长于问题所需' },
  short_answer: { en: 'answer very short', zh: '回答过短' },
  repetition: { en: 'repeated points', zh: '内容重复' },
  fillers: { en: 'frequent filler words', zh: '口头禅较多' },
  weak_role_link: { en: 'link to the role not explicit', zh: '与岗位的联系不明确' },
}

export function demoReviewInterview(r: InterviewReviewRequest): InterviewReviewResult {
  const l = r.language
  const keywords = roleKeywords(r.interview.role, jdTerms(r.jd).slice(0, 6))
  const stories = r.stories.map(parseStoryLine)
  const counts = new Map<IssueKey, number>()
  const questions = r.exchanges.map((e) => {
    const s = analyzeAnswer({ question: e.question, answer: e.answer, durationSeconds: e.durationSeconds, keywords })
    for (const i of s.issues) counts.set(i, (counts.get(i) ?? 0) + 1)
    const worked: string[] = []
    if (s.direct && !s.direct.late) worked.push(pick(l, 'Answers the question early', '较早切入问题'))
    if (s.hasMetric) worked.push(pick(l, 'Includes concrete numbers', '包含具体数字'))
    if (s.hasResult) worked.push(pick(l, 'States a result', '说明了结果'))
    if (!s.ownershipUnclear && s.i > 0) worked.push(pick(l, 'Personal contribution is stated', '说明了个人贡献'))
    const best = stories.map((st) => ({ st, o: overlap(st.text, `${e.question} ${e.answer}`) })).sort((a, b) => b.o - a.o)[0]
    return {
      index: e.index,
      whatWorked: worked,
      couldImprove: s.issues.map((i) => ISSUE_TEXT[i][l]),
      checks: checksFrom(s, l, r.interview.role),
      suggestedStructure: STRUCTURE[s.kind][l],
      relevantStoryId: best && best.o >= 0.3 ? best.st.id : '',
      directAnswerQuote: s.direct?.sentence ?? '',
      ownershipQuestion: ownershipQ(s, l),
      issues: s.issues,
    }
  })
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])
  const used = (st: ReturnType<typeof parseStoryLine>) => r.exchanges.some((e) => overlap(st.title, e.answer) >= 0.5)
  const terms = jdTerms(r.jd)
  const missed = stories.filter((st) => !used(st) && hitsIn(terms, st.text).length > 0).slice(0, 3)
  const strong = questions.filter((q) => q.whatWorked.length >= 2).slice(0, 3)
  return {
    summary: pick(
      l,
      `Demo review of ${r.exchanges.length} question(s) from measured signals.${top.length ? ` Most frequent: ${top.slice(0, 2).map(([i, n]) => `${ISSUE_TEXT[i].en} (${n})`).join('; ')}.` : ''}`,
      `演示点评：基于测量信号回顾了 ${r.exchanges.length} 个问题。${top.length ? `最常见：${top.slice(0, 2).map(([i, n]) => `${ISSUE_TEXT[i].zh}（${n} 次）`).join('；')}。` : ''}`,
    ),
    strongMoments: strong.map((q) => `“${r.exchanges.find((e) => e.index === q.index)?.question.slice(0, 80)}” — ${q.whatWorked.join(l === 'zh' ? '，' : ', ')}`),
    areasToImprove: top.slice(0, 4).map(([i, n]) => pick(l, `${ISSUE_TEXT[i].en} — in ${n} answer(s)`, `${ISSUE_TEXT[i].zh}——${n} 个回答`)),
    topics: r.observations.map((o) => ({ topic: o.split(' — ')[0], observation: o.split(' — ').slice(1).join(' — ') || o })),
    missedOpportunities: missed.map((st) => pick(l, `“${st.title}” wasn’t used, though it shares JD terms (${hitsIn(terms, st.text).join(', ')}).`, `「${st.title}」没有用上，但它与 JD 有重合的词（${hitsIn(terms, st.text).join('、')}）。`)),
    nextPractice: questions
      .filter((q) => q.issues.length)
      .sort((a, b) => b.issues.length - a.issues.length)
      .slice(0, 3)
      .map((q) => pick(l, `Practise “${r.exchanges.find((e) => e.index === q.index)?.question.slice(0, 80)}”: ${ISSUE_TEXT[q.issues[0]].en}`, `练习「${r.exchanges.find((e) => e.index === q.index)?.question.slice(0, 80)}」：${ISSUE_TEXT[q.issues[0]].zh}`)),
    questions,
  }
}

export function demoImproveAnswer(r: ImprovedAnswerRequest) {
  const l = r.language
  const s = analyzeAnswer({ question: r.question, answer: r.answer })
  const out = restructure(r.answer, s)
  const placeholders: string[] = []
  if (s.ownershipUnclear) placeholders.push(pick(l, '[What I personally did: …]', '[我个人做了什么：……]'))
  if ((s.kind === 'behavioral' || s.kind === 'experience') && !s.hasMetric) placeholders.push(pick(l, '[A number or concrete evidence, if you have one]', '[如果有：一个数字或具体证据]'))
  if (!s.hasResult) placeholders.push(pick(l, '[Result: what changed]', '[结果：带来了什么变化]'))
  const sep = s.lang === 'zh' ? '' : ' '
  const notes = [
    pick(l, 'Demo: your own sentences, reordered with fillers and repeats removed. Nothing was added.', '演示：使用你自己的句子，调整了顺序并去掉口头禅和重复，没有添加任何内容。'),
    ...(out.moved ? [pick(l, 'The direct answer now comes first.', '直接回答已移到开头。')] : []),
  ]
  return { improvedDraft: [out.text, ...placeholders].join(sep), notes, placeholders }
}

export function demoDetectPatterns(r: PatternRequest) {
  const l = r.language
  const parsed = r.observations.flatMap((line) => {
    const m = /^\[([^\]]+)\]\s*\(([^)]*)\)\s*(\w+)/.exec(line)
    return m && (ISSUE_KEYS as readonly string[]).includes(m[3]) ? [{ id: m[1], context: m[2], issue: m[3] as IssueKey }] : []
  })
  const patterns = ISSUE_KEYS.flatMap((issue) => {
    const ev = parsed.filter((p) => p.issue === issue)
    if (new Set(ev.map((e) => e.id)).size < 3 || new Set(ev.map((e) => e.context)).size < 2) return []
    return [{ issue, title: pick(l, `Recurring: ${ISSUE_TEXT[issue].en}`, `反复出现：${ISSUE_TEXT[issue].zh}`), evidenceIds: ev.map((e) => e.id), suggestion: PLAYBOOK_RULE[issue][l], playbookRule: PLAYBOOK_RULE[issue][l] }]
  })
  return { patterns }
}
