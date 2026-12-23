// Demo implementations of the Studio tasks, used when no API key is configured.
// They only do what deterministic rules can do honestly: split text, match words
// literally, reorder, tidy formatting, and fill templates with the user's own
// fact text. They cannot understand meaning across languages, and say so.
import { overlap } from './careerFacts'
import { has, VOCAB } from './demoAgent'
import { CodedError } from './errors'
import { suggestResumeLanguage } from './opportunities'
import type { z } from 'zod'
import type {
  DraftUnitRequest,
  ExtractFactsSchema,
  FactDetectRequest,
  FactDetectionSchema,
  JdAnalysisResult,
  JdRequest,
  MaterialRequest,
  OptimizeRequest,
  ParsedResume,
  ParseResumeRequest,
  TailorRequest,
  TailorResult,
} from './schemas'

interface FactRow {
  id: string
  category: string
  subject: string
  text: string
}

/** Reverse of factLine(): "[id] (category · subject) text". */
export function parseFactLine(line: string): FactRow | null {
  const m = /^\[([^\]]+)\]\s*\(([^)·]+?)(?:\s*·\s*([^)]*))?\)\s*(.*)$/.exec(line)
  return m ? { id: m[1], category: m[2].trim(), subject: (m[3] ?? '').trim(), text: m[4].trim() } : null
}
const rows = (facts: string[]) => facts.map(parseFactLine).filter((x): x is FactRow => !!x)
/** Strip list markers ("- ", "• ", "1. ", "2、") but keep leading numbers like "2+ years". */
const clean = (l: string) => l.replace(/^\s*(?:[-*•·]|\d{1,2}[.、)）])\s*/, '').trim()

function blocks(jd: string) {
  const ls = jd.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const out = { resp: [] as string[], must: [] as string[], nice: [] as string[] }
  let mode: keyof typeof out | null = null
  for (const l of ls) {
    if (/^(岗位职责|工作职责|工作内容|职位描述|responsibilit|what you.?ll do|the role|key duties)/i.test(l)) {
      mode = 'resp'
      continue
    }
    if (/^(任职要求|岗位要求|任职资格|职位要求|requirements?|qualifications?|what you.?ll need|must have|about you)/i.test(l)) {
      mode = 'must'
      continue
    }
    if (/^(加分项|优先|nice to have|preferred|bonus)/i.test(l)) {
      mode = 'nice'
      continue
    }
    const c = clean(l)
    if (!c) continue
    if (/(优先|加分|preferred|is a plus|nice to have|bonus)/i.test(c)) out.nice.push(c)
    else if (mode) out[mode].push(c)
  }
  return out
}

export function demoJd(req: JdRequest): JdAnalysisResult {
  const facts = rows(req.facts)
  const jd = req.job.jd
  const b = blocks(jd)
  const requirements = b.must.length ? b.must : jd.split(/[\n。.;；]/).map(clean).filter((l) => l.length > 8).slice(0, 6)
  const strong: JdAnalysisResult['strong'] = []
  const partial: JdAnalysisResult['partial'] = []
  const unknowns: string[] = []
  for (const r of requirements) {
    const best = facts.map((f) => ({ f, s: overlap(r, `${f.subject} ${f.text}`) })).sort((a, b) => b.s - a.s)[0]
    if (best && best.s >= 0.34) strong.push({ requirement: r, evidence: best.f.text, factIds: [best.f.id] })
    else if (best && best.s >= 0.15) partial.push({ requirement: r, evidence: best.f.text, factIds: [best.f.id] })
    else unknowns.push(r)
  }
  if (req.job.market === 'cn' && !/(visa|sponsor|签证|外籍|外国)/i.test(jd)) unknowns.push('Visa / foreign-candidate support is not stated.')
  const hits = (kws: string[]) => kws.filter((k) => has(jd, k))
  const trackScores = req.tracks.map((t) => ({ t, n: hits([t.name, ...t.description.split(/[,.，、]/)].map((x) => x.trim()).filter(Boolean)).length }))
  const track = trackScores.sort((a, b) => b.n - a.n)[0]
  const lang = suggestResumeLanguage(req.job.market, jd)
  const related = facts.filter((f) => overlap(`${f.subject} ${f.text}`, jd) > 0.15)
  return {
    roleSummary: jd.split(/\r?\n/).map((l) => l.trim()).find((l) => l.length > 10)?.slice(0, 160) ?? '',
    responsibilities: b.resp.slice(0, 8),
    mustHave: b.must.slice(0, 8),
    niceToHave: b.nice.slice(0, 6),
    keywords: hits(VOCAB).slice(0, 12),
    priorities: [],
    strong,
    partial,
    gaps: [],
    unknowns,
    relevantFactIds: related.map((f) => f.id),
    relevantProjects: related.filter((f) => f.category === 'project').map((f) => f.subject || f.text).slice(0, 4),
    suggestedTrackId: track && track.n > 0 ? track.t.id : (req.tracks[0]?.id ?? ''),
    trackReason: track && track.n > 0 ? `Demo: the JD mentions words associated with “${track.t.name}”.` : 'Demo: no track-specific words found; defaulting to the first track.',
    suggestedLanguage: lang === 'both' ? 'undecided' : lang,
    languageReason:
      req.job.market === 'my' ? 'Roles outside mainland China default to English.' : lang === 'zh' ? 'The JD is written mainly in Chinese.' : lang === 'en' ? 'The JD is written in English.' : 'The JD mixes Chinese and English.',
    stories: related.slice(0, 3).map((f) => f.text),
    interviewQuestions: [],
  }
}

export function demoTailor(req: TailorRequest): TailorResult {
  const jd = req.job.jd
  const score = (line: string) => overlap(line.replace(/^\[[^\]]+\]\s*/, ''), jd)
  const order = (entries: string[]) =>
    entries
      .map((e) => ({ id: /^\[([^\]]+)\]/.exec(e)?.[1] ?? '', s: score(e) }))
      .filter((x) => x.id)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.id)
  const linked = new Set(
    req.editable.concat(req.protectedUnits).flatMap((l) => (/\(facts: ([^)]*)\)/.exec(l)?.[1] ?? '').split(',').map((x) => x.trim()).filter(Boolean)),
  )
  const facts = rows(req.facts)
  return {
    strategy: 'Demo: entries reordered by how many JD words they share. Wording is not rewritten in demo mode.',
    experienceOrder: order(req.entries.experience),
    projectOrder: order(req.entries.projects),
    rewrites: [],
    deemphasize: [],
    missingFacts: facts
      
      .filter((f) => !linked.has(f.id) && overlap(`${f.subject} ${f.text}`, jd) >= 0.2)
      .slice(0, 5)
      .map((f) => ({ factId: f.id, reason: 'Shares words with the JD (demo, literal match).' })),
  }
}

/** Formatting only: spacing, punctuation, leading filler. It does not rewrite meaning. */
export function demoOptimize(req: OptimizeRequest): { text: string; reasons: string[] } {
  let t = req.text.replace(/\s+/g, ' ').trim()
  const reasons: string[] = []
  if (req.language === 'en') {
    const before = t
    t = t.replace(/^(responsible for|was responsible for|in charge of)\s+/i, '').replace(/\.$/, '')
    t = t.charAt(0).toUpperCase() + t.slice(1)
    if (t !== before) reasons.push('Removed filler and trailing period; capitalised the first word.')
  } else {
    const before = t
    t = t.replace(/,/g, '，').replace(/;/g, '；').replace(/(?<=[一-鿿])\s+(?=[一-鿿])/g, '').replace(/。$/, '')
    if (t !== before) reasons.push('统一使用中文标点，去掉多余空格和句末句号。')
  }
  if (!reasons.length) reasons.push(req.language === 'zh' ? '演示模式只能整理格式，内容表达需要 Claude。' : 'Demo mode only tidies formatting; rewording needs Claude.')
  return { text: t, reasons }
}

export function demoMaterial(req: MaterialRequest): { content: string; rationale: string } {
  // Demo can't translate: only use facts already written in the material's language.
  const isZh = (x: string) => /[\u4e00-\u9fff]/.test(x)
  const facts = rows(req.facts)
    .filter((f) => (req.materialLanguage === 'zh' ? isZh(f.text) : !isZh(f.text)))
    .slice(0, 2)
  const f1 = facts[0]?.text ?? ''
  const f2 = facts[1]?.text ?? ''
  const zh = req.materialLanguage === 'zh'
  const t = req.job.title
  const c = req.job.company
  const templates: Record<string, string> = zh
    ? {
        boss_greeting: `您好，看到${c}的${t}岗位。${f1 ? `我${f1.replace(/^我/, '')}` : ''}${f2 ? `；${f2}` : ''}。和岗位要求比较贴合，方便的话想发简历给您看看。`,
        boss_followup: `您好，前几天就${t}岗位和您打过招呼，想跟进一下是否有机会进一步沟通，谢谢！`,
        selling_points: facts.map((f) => `· ${f.text}`).join('\n'),
        xiaohongshu_dm: `你好！看到你分享的${c}${t}机会，想了解一下。${f1 ? `我之前${f1.replace(/^我/, '')}，` : ''}不知道方便多聊几句吗？`,
        short_intro: `${f1}${f2 ? `；${f2}` : ''}。`,
        background_summary: facts.map((f) => `· ${f.text}`).join('\n'),
        cover_letter: `您好，\n\n我希望应聘${c}的${t}岗位。${f1}${f2 ? `；${f2}` : ''}。\n\n期待有机会进一步交流。`,
        application_intro: `我对${c}的${t}岗位很有兴趣。${f1}${f2 ? `；${f2}` : ''}。`,
        screening_answer: req.savedAnswer || '',
        linkedin_recruiter: '',
        linkedin_connection: '',
        other: '',
      }
    : {
        linkedin_recruiter: `Hi — I came across the ${t} role at ${c}.${f1 ? ` ${f1}.` : ''}${f2 ? ` ${f2}.` : ''} Would you be open to a short chat about the role?`,
        linkedin_connection: `Hi, I'm interested in the ${t} role at ${c}${f1 ? ` — ${f1}` : ''}. Would love to connect.`.slice(0, 300),
        application_intro: `I'm applying for the ${t} role at ${c}.${f1 ? ` ${f1}.` : ''}${f2 ? ` ${f2}.` : ''}`,
        cover_letter: `Dear Hiring Team,\n\nI'm applying for the ${t} position at ${c}.${f1 ? ` ${f1}.` : ''}${f2 ? ` ${f2}.` : ''}\n\nI'd welcome the chance to discuss how I can contribute.\n\nBest regards`,
        selling_points: facts.map((f) => `• ${f.text}`).join('\n'),
        screening_answer: req.savedAnswer || '',
        boss_greeting: `Hello, I saw the ${t} role at ${c}.${f1 ? ` ${f1}.` : ''}`,
        boss_followup: `Hello, following up on the ${t} role — happy to share more if helpful.`,
        xiaohongshu_dm: `Hi! I saw your post about the ${t} opportunity at ${c}${f1 ? ` — ${f1}` : ''}. Could we chat?`,
        short_intro: `${f1}${f2 ? ` ${f2}` : ''}`,
        background_summary: facts.map((f) => `• ${f.text}`).join('\n'),
        other: '',
      }
  const content = (templates[req.type] ?? '').replace(/(；|。)\1+/g, '$1').replace(/^。/, '')
  if (!content.trim()) throw new CodedError('demo_unsupported')
  return {
    content,
    rationale: zh ? '演示模板：直接填入了你的前两条相关事实原文，没有针对岗位改写。请自行修改。' : 'Demo template: your first two relevant facts inserted as written, not tailored. Please edit.',
  }
}

export function demoDetectFact(req: FactDetectRequest): z.infer<typeof FactDetectionSchema> {
  const facts = rows(req.facts)
  const matched = facts.filter((f) => overlap(req.statement, f.text) >= 0.6 || overlap(f.text, req.statement) >= 0.6)
  return {
    isNewFact: matched.length === 0,
    fact: { text: req.statement.trim(), category: 'other', subject: '' },
    matchedFactIds: matched.map((f) => f.id),
    reason: matched.length ? 'Demo: shares most words with an existing fact.' : 'Demo: no existing fact shares most of these words — please check whether this is really new.',
  }
}

/** One fact per bullet line, under the nearest heading. */
export function demoExtractFacts(profileMarkdown: string): z.infer<typeof ExtractFactsSchema> {
  const out: z.infer<typeof ExtractFactsSchema>['facts'] = []
  const cat: Record<string, z.infer<typeof ExtractFactsSchema>['facts'][number]['category']> = {
    experience: 'experience',
    projects: 'project',
    skills: 'skill',
    education: 'education',
  }
  let section = ''
  let subject = ''
  for (const raw of profileMarkdown.split(/\r?\n/)) {
    const l = raw.trim()
    if (!l) continue
    const h2 = /^##\s+(.+)$/.exec(l)
    if (h2) {
      const name = h2[1].toLowerCase()
      section = /experience|经历|internship|work/.test(name) && !/project|项目/.test(name) ? 'experience' : /project|项目/.test(name) ? 'projects' : /skill|技能/.test(name) ? 'skills' : /education|教育/.test(name) ? 'education' : ''
      subject = ''
      continue
    }
    if (!section || l.startsWith('# ')) continue
    const isBullet = /^[-*•·]\s+/.test(l)
    if (!isBullet && (/^#{3,}\s+/.test(l) || l.length < 60)) {
      subject = l.replace(/^#+\s*/, '').replace(/[:：]$/, '')
      if (section !== 'skills') continue
    }
    const text = clean(l)
    if (text) out.push({ category: cat[section], subject, text })
  }
  return { facts: out }
}

export function demoDraftUnit(req: DraftUnitRequest): { text: string; reason: string } {
  const facts = rows(req.facts)
  const zhFact = facts.some((f) => /[一-鿿]/.test(f.text))
  const enFact = facts.some((f) => /[a-z]/i.test(f.text) && !/[一-鿿]/.test(f.text))
  // Writing a native draft in another language needs real language understanding.
  if ((req.language === 'en' && zhFact) || (req.language === 'zh' && enFact)) throw new CodedError('demo_unsupported')
  return { text: facts.map((f) => f.text).join('; '), reason: 'Demo: fact text used as written.' }
}

const SECTION_HEADS: Array<[RegExp, 'summary' | 'experience' | 'projects' | 'education' | 'skills']> = [
  [/^(summary|profile|about|个人总结|个人简介|自我评价)/i, 'summary'],
  [/^(experience|work experience|employment|internships?|工作经历|实习经历|工作经验)/i, 'experience'],
  [/^(projects?|项目经历|项目经验)/i, 'projects'],
  [/^(education|教育背景|教育经历)/i, 'education'],
  [/^(skills?|技能|专业技能|技能证书)/i, 'skills'],
]

export function demoParseResume(req: ParseResumeRequest): ParsedResume {
  const out: ParsedResume = { name: '', contact: '', summary: '', experience: [], projects: [], education: [], skills: [] }
  let section: (typeof SECTION_HEADS)[number][1] | 'header' = 'header'
  const facts = rows(req.facts)
  for (const raw of req.text.split(/\r?\n/)) {
    const l = raw.trim()
    if (!l) continue
    const head = SECTION_HEADS.find(([re]) => re.test(l.replace(/^#+\s*/, '')) && l.length < 30)
    if (head) {
      section = head[1]
      continue
    }
    if (section === 'header') {
      if (!out.name) out.name = l.replace(/^#+\s*/, '')
      else out.contact = out.contact ? `${out.contact} | ${l}` : l
    } else if (section === 'summary') out.summary = out.summary ? `${out.summary} ${l}` : l
    else if (section === 'skills') out.skills.push(clean(l))
    else {
      const list = out[section]
      const isBullet = /^[-*•·]\s+/.test(l)
      if (!isBullet || !list.length) {
        const [heading, subheading = '', dates = ''] = l.replace(/^#+\s*/, '').split(/\s*[|｜]\s*/)
        list.push({ heading, subheading, dates, bullets: [] })
      } else {
        const text = clean(l)
        const fact = facts.find((f) => overlap(text, f.text) >= 0.6)
        list[list.length - 1].bullets.push({ text, factIds: fact ? [fact.id] : [] })
      }
    }
  }
  return out
}
