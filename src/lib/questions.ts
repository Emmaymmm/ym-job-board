// Question Bank: reusable interview questions with their real phrasings,
// where they were asked, linked stories, and the user's current answer.
import { QUESTION_CATEGORIES, type QuestionCategoryId } from './schemas'

export type QuestionSource = 'ai_predicted' | 'real_interview' | 'manual'
export type AnswerState = 'none' | 'draft' | 'confirmed' | 'locked'

/** One original wording, as asked (real interviews) or suggested. */
export interface Phrasing {
  text: string
  company: string
  role: string
  interviewId: string
  real: boolean
  at: number
}

export interface InterviewQuestion {
  id: string
  canonicalQuestion: string
  displayQuestion: string
  /** Normalised family key; same family = same question in other words. */
  family: string
  /** Built-in categories, or any custom label. */
  category: QuestionCategoryId | string
  source: QuestionSource
  company: string
  role: string
  applicationId: string
  interviewId: string
  phrasings: Phrasing[]
  linkedStoryIds: string[]
  /** Times asked in real interviews. */
  askedCount: number
  currentAnswer: string
  bestAnswer: string
  answerState: AnswerState
  createdAt: number
  updatedAt: number
  lastPracticedAt: number
}

/**
 * Obvious duplicate families. Deliberately narrow: "Why this company?" and
 * "Why this role?" stay separate, and anything unmatched only merges when the
 * normalised wording is identical.
 */
const FAMILIES: Array<{ key: string; canonical: { en: string; zh: string }; category: QuestionCategoryId; re: RegExp }> = [
  { key: 'about_me', canonical: { en: 'Tell me about yourself', zh: '请做一下自我介绍' }, category: 'personal', re: /tell me (a bit |a little )?about yourself|introduce yourself|walk me through your (background|resume|cv)|自我介绍|介绍一下(你)?自己|介绍下(你)?自己|简单介绍.{0,3}自己/i },
  { key: 'why_company', canonical: { en: 'Why this company?', zh: '为什么想加入我们公司？' }, category: 'company', re: /why (do you want to (join|work (at|for)) (us|this company|[A-Z][\w]*)|this company|our company|us\b)|为什么.{0,6}(我们公司|加入我们|选择我们|来我们)/i },
  { key: 'why_role', canonical: { en: 'Why this role?', zh: '为什么选择这个岗位？' }, category: 'role', re: /why (this|the) (role|position|job)|why (do you want|would you like|are you (interested|applying)) (in |for |to (do |take )?)?(this|the) (role|position|job)|为什么.{0,6}(这个岗位|这个职位|这份工作)/i },
  { key: 'why_ai', canonical: { en: 'Why AI?', zh: '为什么想做 AI 方向？' }, category: 'ai', re: /why (ai|artificial intelligence)\b|why (do you want to|are you interested in) (work(ing)? in )?ai\b|为什么.{0,6}(做|选择|转).{0,3}ai/i },
  { key: 'strengths', canonical: { en: 'What are your strengths?', zh: '你的优势是什么？' }, category: 'personal', re: /(your|greatest|biggest) strengths?|你的(优势|优点|长处)/i },
  { key: 'weaknesses', canonical: { en: 'What are your weaknesses?', zh: '你的缺点是什么？' }, category: 'personal', re: /(your|greatest|biggest) weakness(es)?|你的(缺点|不足|短板)/i },
  { key: 'transition', canonical: { en: 'Why are you changing direction?', zh: '为什么想转换方向？' }, category: 'personal', re: /why (are you |did you )?(switch|transition|change|move)(ing)? (career|direction|industr|from)|为什么.{0,6}(转行|转型|换方向|跨行)/i },
  { key: 'questions_for_us', canonical: { en: 'Do you have any questions for us?', zh: '你有什么想问我们的吗？' }, category: 'for_interviewer', re: /(any|do you have( any)?) questions for (us|me)|你有什么(问题|想问)/i },
]

const normalize = (s: string) => s.toLowerCase().replace(/[\s\p{P}]+/gu, ' ').trim()

const WHY_COMPANY = FAMILIES.find((f) => f.key === 'why_company')!

export function familyOf(text: string, company = ''): { key: string; canonical?: { en: string; zh: string }; category?: QuestionCategoryId } {
  const hit = FAMILIES.find((f) => f.re.test(text))
  if (hit) return { key: hit.key, canonical: hit.canonical, category: hit.category }
  // "Why MiniMax?" — "why" plus the company's name (or a single capitalised name).
  const t = text.trim()
  const named = company.trim() && new RegExp(`^why\\b.{0,30}${company.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(t)
  if (named || /^[Ww]hy\s+[A-Z][\w.-]+\s*[?？]?$/.test(t)) return { key: WHY_COMPANY.key, canonical: WHY_COMPANY.canonical, category: WHY_COMPANY.category }
  return { key: `text:${normalize(text)}` }
}

/** Literal category guess (demo mode and manual entry default). */
export function guessCategory(text: string): QuestionCategoryId {
  const f = familyOf(text)
  if (f.category) return f.category
  const s = text.toLowerCase()
  if (/tell me about a time|describe a (time|situation)|example of|conflict|disagree|challenge|failure|mistake|举个例子|讲一个|冲突|困难|失败/.test(s)) return 'behavioral'
  if (/\b(ai|llm|model|prompt|rag|agent|gpt|claude)\b|大模型|人工智能|智能体/.test(s)) return 'ai'
  if (/client|customer|deploy|implementation|integrat|solution|客户|交付|实施|落地/.test(s)) return 'fde'
  if (/product|feature|user|roadmap|metric|prioriti|产品|需求|用户|指标/.test(s)) return 'product'
  if (/design|architecture|api|sql|code|system|技术|架构|接口/.test(s)) return 'technical'
  if (/estimate|how many|case|market size|估算|案例/.test(s)) return 'case'
  if (/project|experience|internship|your role|项目|经历|实习|负责/.test(s)) return 'experience'
  return 'role'
}

export const KNOWN_CATEGORIES = QUESTION_CATEGORIES

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : [])

export function parseQuestions(raw: unknown): InterviewQuestion[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((r) => {
    if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !str(r.displayQuestion).trim()) return []
    return [
      {
        id: r.id,
        canonicalQuestion: str(r.canonicalQuestion) || str(r.displayQuestion),
        displayQuestion: str(r.displayQuestion),
        family: str(r.family) || familyOf(str(r.displayQuestion)).key,
        category: str(r.category) || 'role',
        source: r.source === 'ai_predicted' || r.source === 'real_interview' ? r.source : 'manual',
        company: str(r.company),
        role: str(r.role),
        applicationId: str(r.applicationId),
        interviewId: str(r.interviewId),
        phrasings: Array.isArray(r.phrasings)
          ? r.phrasings.flatMap((p: Record<string, unknown>) =>
              p && typeof p.text === 'string' ? [{ text: p.text, company: str(p.company), role: str(p.role), interviewId: str(p.interviewId), real: p.real === true, at: Number(p.at) || Date.now() }] : [],
            )
          : [],
        linkedStoryIds: strs(r.linkedStoryIds),
        askedCount: Number(r.askedCount) || 0,
        currentAnswer: str(r.currentAnswer),
        bestAnswer: str(r.bestAnswer),
        answerState: r.answerState === 'draft' || r.answerState === 'confirmed' || r.answerState === 'locked' ? r.answerState : 'none',
        createdAt: Number(r.createdAt) || Date.now(),
        updatedAt: Number(r.updatedAt) || Date.now(),
        lastPracticedAt: Number(r.lastPracticedAt) || 0,
      } satisfies InterviewQuestion,
    ]
  })
}

export interface QuestionInput {
  text: string
  source: QuestionSource
  category?: string
  canonical?: string
  company?: string
  role?: string
  applicationId?: string
  interviewId?: string
  storyIds?: string[]
  lang: 'en' | 'zh'
}

/**
 * Add a question, or record another phrasing on the existing question of the
 * same family. A real-interview phrasing is always kept in its original words.
 */
export function upsertQuestion(list: InterviewQuestion[], x: QuestionInput): { list: InterviewQuestion[]; id: string; merged: boolean } {
  const text = x.text.trim()
  const fam = familyOf(text, x.company)
  const real = x.source === 'real_interview'
  const phrasing: Phrasing = { text, company: x.company ?? '', role: x.role ?? '', interviewId: x.interviewId ?? '', real, at: Date.now() }
  const existing = list.find((q) => q.family === fam.key)
  if (existing) {
    // Same interview, same wording: nothing new.
    const dup = existing.phrasings.some((p) => p.interviewId === phrasing.interviewId && normalize(p.text) === normalize(text) && p.real === real)
    const next: InterviewQuestion = dup
      ? existing
      : {
          ...existing,
          phrasings: [...existing.phrasings, phrasing],
          askedCount: existing.askedCount + (real ? 1 : 0),
          linkedStoryIds: [...new Set([...existing.linkedStoryIds, ...(x.storyIds ?? [])])],
          updatedAt: Date.now(),
        }
    return { list: list.map((q) => (q.id === existing.id ? next : q)), id: existing.id, merged: true }
  }
  const now = Date.now()
  const q: InterviewQuestion = {
    id: crypto.randomUUID(),
    canonicalQuestion: x.canonical?.trim() || fam.canonical?.[x.lang] || text,
    displayQuestion: text,
    family: fam.key,
    category: x.category || fam.category || guessCategory(text),
    source: x.source,
    company: x.company ?? '',
    role: x.role ?? '',
    applicationId: x.applicationId ?? '',
    interviewId: x.interviewId ?? '',
    phrasings: [phrasing],
    linkedStoryIds: x.storyIds ?? [],
    askedCount: real ? 1 : 0,
    currentAnswer: '',
    bestAnswer: '',
    answerState: 'none',
    createdAt: now,
    updatedAt: now,
    lastPracticedAt: 0,
  }
  return { list: [...list, q], id: q.id, merged: false }
}

/** Companies the question was asked or suggested for. */
export const questionCompanies = (q: InterviewQuestion) => [...new Set(q.phrasings.map((p) => p.company).filter(Boolean))]
export const isReal = (q: InterviewQuestion) => q.askedCount > 0
