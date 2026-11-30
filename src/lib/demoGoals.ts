// Rule-based goal parsing and checkpoint templates for when no API key is set.
// Recognises numbers, dates and a few keywords; labelled "local rules" in the UI.
import { addDays, isoDate } from './events'
import type { GoalBreakdownRequest, GoalParse, GoalParseRequest } from './schemas'

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 }
const pad = (n: number) => String(n).padStart(2, '0')

/** A month/day in the future (this year, or next if already past). */
function nextDate(month: number, day: number, today: Date): string {
  let y = today.getFullYear()
  const d = new Date(y, month - 1, day)
  if (d < new Date(today.getFullYear(), today.getMonth(), today.getDate())) y++
  return `${y}-${pad(month)}-${pad(day)}`
}
const lastDayOf = (year: number, month: number) => isoDate(new Date(year, month, 0))

export function parseDeadline(text: string, todayIso: string): string {
  const [ty, tm, td] = todayIso.split('-').map(Number)
  const today = new Date(ty, tm - 1, td)
  const t = text.toLowerCase()
  let m = /(\d{4})-(\d{2})-(\d{2})/.exec(t)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = /(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/.exec(text)
  if (m) return nextDate(+m[1], +m[2], today)
  m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/.exec(t)
  if (m) return nextDate(MONTHS[m[1]], +m[2], today)
  m = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/.exec(t)
  if (m) return nextDate(MONTHS[m[2]], +m[1], today)
  // "before November" / "11月前" → the last day of the previous month
  m = /before\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/.exec(t) ?? (/(\d{1,2})\s*月(?:之)?前/.exec(text) as RegExpExecArray | null)
  if (m) {
    const month = MONTHS[m[1]] ?? +m[1]
    const year = month <= tm ? ty + 1 : ty
    return lastDayOf(year, month - 1)
  }
  if (/this week|本周|这周/.test(t)) return isoDate(addDays(today, (7 - today.getDay()) % 7))
  if (/this month|本月|这个月/.test(t)) return lastDayOf(ty, tm)
  if (/next month|下个月/.test(t)) return lastDayOf(ty, tm + 1)
  return ''
}

export function demoParseGoal(req: GoalParseRequest): GoalParse {
  const text = req.text.trim()
  const t = text.toLowerCase()
  const deadline = parseDeadline(text, req.today)
  const num = /(\d+)/.exec(text)
  const market: GoalParse['market'] = /china|中国|大陆/.test(t) ? 'cn' : /malaysia|马来|international|overseas|海外|singapore|新加坡/.test(t) ? 'my' : 'any'
  // Interview sources first: "review 3 interviews" is not about opportunities.
  const interviewSource = /practi[cs]e|mock|练习|模拟面试/.test(t) ? 'interview_practice_sessions' : /review.{0,20}interview|interview.{0,20}review|复盘/.test(t) ? 'interview_reviews' : /\bstor(y|ies)\b|故事/.test(t) ? 'stories_prepared' : ''
  const isApps = !interviewSource && /appl|投递|申请|网申/.test(t)
  const isReview = !interviewSource && /review|opportunit|浏览|查看机会/.test(t)
  const learning = /\blearn|学习|学会|course|课程|understand|fundamentals|basics/.test(t)
  const category: GoalParse['category'] = interviewSource
    ? 'interview'
    : isApps
    ? 'applications'
    : /resume|cv|简历/.test(t)
      ? 'resume'
      : /website|网站|site/.test(t)
        ? 'website'
        : /portfolio|作品集/.test(t)
          ? 'portfolio'
          : /interview|面试/.test(t)
            ? 'interview'
            : /project|case study|项目|案例/.test(t)
              ? 'project'
              : learning
                ? 'learning'
                : 'custom'
  const quantity = !!num && (isApps || isReview || !!interviewSource)
  const role = /(?:to|for)\s+\d+\s+([a-z][a-z ]{2,30}?)\s+(?:roles|jobs|positions)/.exec(t)?.[1]?.replace(/\b(china|malaysia|ai)\b/g, '').trim() ?? ''
  const title = text
    .replace(/^(i\s+(?:want|would like|'d like|need)\s+to|我想要?|我希望|我要)\s*/i, '')
    .replace(/\s*(?:before|by|until)\s+.+$/i, '')
    .replace(/\s*(?:this week|this month)\.?$/i, '')
    .replace(/[。.!！]+$/, '')
    .trim()
  return {
    title: title.charAt(0).toUpperCase() + title.slice(1),
    description: '',
    type: quantity ? 'quantity' : learning ? 'learning' : 'milestone',
    category,
    targetValue: quantity ? Number(num![1]) : 0,
    unit: quantity ? (isApps ? (req.language === 'zh' ? '份申请' : 'applications') : isReview ? (req.language === 'zh' ? '个机会' : 'opportunities') : interviewSource === 'interview_practice_sessions' ? (req.language === 'zh' ? '次练习' : 'sessions') : interviewSource === 'interview_reviews' ? (req.language === 'zh' ? '次复盘' : 'reviews') : interviewSource ? (req.language === 'zh' ? '个故事' : 'stories') : '') : '',
    deadline,
    progressSource: quantity && isApps ? 'applications_applied' : quantity && isReview ? 'opportunities_reviewed' : quantity && interviewSource ? interviewSource : category === 'resume' ? 'resume_finalized' : 'none',
    market,
    roleHint: role,
  }
}

const TEMPLATES: Array<{ match: RegExp; en: string[]; zh: string[] }> = [
  { match: /sql/i, en: ['SELECT and WHERE', 'JOINs', 'GROUP BY and aggregates', 'Window functions', 'Practice project'], zh: ['SELECT 与 WHERE', '多表 JOIN', 'GROUP BY 与聚合', '窗口函数', '练习项目'] },
  { match: /website|site|网站/i, en: ['Finalize structure', 'Build the hero section', 'Finish project pages', 'Add bilingual mode', 'Test on mobile', 'Deploy'], zh: ['确定信息架构', '完成首屏', '完成项目页', '加入双语', '手机端测试', '上线部署'] },
  { match: /portfolio|作品集/i, en: ['Choose projects to feature', 'Write case studies', 'Design the layout', 'Get feedback', 'Publish'], zh: ['选定展示项目', '撰写案例', '设计版式', '收集反馈', '发布'] },
  { match: /case study|案例/i, en: ['Outline the story', 'Gather screenshots and data', 'Write the draft', 'Get feedback', 'Publish'], zh: ['梳理故事线', '整理截图和数据', '完成初稿', '收集反馈', '发布'] },
  { match: /resume|简历/i, en: ['Pick target roles', 'Update experience bullets', 'Optimize wording', 'Confirm every section', 'Export and proofread'], zh: ['确定目标岗位', '更新经历要点', '优化措辞', '逐段确认', '导出并校对'] },
  { match: /api/i, en: ['HTTP and REST basics', 'Authentication', 'Read API docs', 'Call an API end to end', 'Explain an integration out loud'], zh: ['HTTP 与 REST 基础', '鉴权方式', '阅读 API 文档', '完整调用一个 API', '能口头讲清一次集成'] },
  { match: /rag|agent|llm/i, en: ['Core concepts', 'Build a small prototype', 'Evaluate results', 'Write up what you learned'], zh: ['核心概念', '做一个小原型', '评估效果', '总结所学'] },
]

/** Template checkpoints; null when no template applies. */
export function demoBreakdown(req: GoalBreakdownRequest): { milestones: string[] } {
  const hit = TEMPLATES.find((x) => x.match.test(`${req.title} ${req.description}`))
  if (hit) return { milestones: req.language === 'zh' ? hit.zh : hit.en }
  return { milestones: req.language === 'zh' ? ['明确目标范围', '完成主要部分', '检查与修改', '完成并总结'] : ['Define the scope', 'Do the main work', 'Review and refine', 'Finish and wrap up'] }
}
