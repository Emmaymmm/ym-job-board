// One way in for résumés: a file (this app's .json, a Resume Forge .json or .md) or pasted text.
// Forge documents keep their exact A4 layout (stored as the résumé's `forge` copy) and are also
// turned into the library's sections, so Studio and AI tailoring can use the wording.
import type { ForgeDoc } from './forge'
import {
  emptySections,
  newEntry,
  newUnit,
  parseResumeFile,
  type ResumeEntry,
  type ResumeLang,
  type ResumeLibrary,
  type ResumeSections,
  type ResumeTemplate,
  type ResumeVersion,
  type SectionKey,
} from './resumes'

export interface ImportedResume {
  name: string
  language: ResumeLang
  template: ResumeTemplate
  sections: ResumeSections
  /** Set when the source was a Resume Forge document: the A4 editor opens it exactly as it was. */
  forge?: ForgeDoc
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})

/** Chinese when Chinese characters make up a fair share of the letters (names and tech words are often Latin). */
export function languageOf(text: string): ResumeLang {
  const cjk = text.match(/[一-鿿]/g)?.length ?? 0
  const latin = text.match(/[A-Za-z]+/g)?.length ?? 0
  return cjk > 0 && cjk >= latin ? 'zh' : 'en'
}

/** A Resume Forge résumé: { profile, sections: [{ title, kind, entries | items | text }] }. */
const isForgeDoc = (v: unknown): v is ForgeDoc => {
  const o = obj(v)
  return !!o.profile && typeof o.profile === 'object' && Array.isArray(o.sections)
}

/** Which library section a Forge heading belongs to. */
function keyFor(title: string, kind: string): SectionKey {
  const t = title.toLowerCase()
  if (/summary|profile|about|objective|个人|总结|简介|优势|评价/.test(t)) return 'summary'
  if (/project|项目|作品/.test(t)) return 'projects'
  if (/educat|school|academic|教育|学历|学校/.test(t)) return 'education'
  if (/skill|tool|certific|language|技能|证书|语言|工具/.test(t)) return 'skills'
  if (/experience|work|employ|intern|career|经历|工作|实习|任职/.test(t)) return 'experience'
  return kind === 'list' ? 'skills' : kind === 'text' ? 'summary' : 'experience'
}

/** Forge document → library sections (wording unchanged; the user's own text counts as confirmed). */
export function forgeToSections(doc: ForgeDoc): ResumeSections {
  const s = emptySections()
  const p = obj(doc.profile)
  s.name = str(p.name)
  s.contact = [str(p.headline), [str(p.phone), str(p.email), str(p.location), str(p.website)].filter(Boolean).join(' | ')].filter(Boolean).join('\n')
  if (str(p.photo).startsWith('data:image/')) s.photo = str(p.photo)
  const summary: string[] = []
  for (const raw of arr(doc.sections)) {
    const sec = obj(raw)
    if (sec.hidden) continue
    const title = str(sec.title)
    const kind = str(sec.kind)
    const key = keyFor(title, kind)
    if (title && !s.titles[key]) s.titles[key] = title
    const bullets = (v: unknown) => arr(v).map((b) => (typeof b === 'string' ? b : str(obj(b).text))).filter((x) => x.trim())
    if (key === 'summary') {
      summary.push(...(kind === 'text' ? [str(sec.text)] : kind === 'list' ? bullets(sec.items) : arr(sec.entries).flatMap((e) => bullets(obj(e).bullets))))
    } else if (key === 'skills') {
      const items = kind === 'text' ? str(sec.text).split('\n') : kind === 'list' ? bullets(sec.items) : arr(sec.entries).map((e) => [str(obj(e).title), ...bullets(obj(e).bullets)].filter(Boolean).join(': '))
      s.skills.push(...items.filter((x) => x.trim()).map((x) => newUnit(x.trim(), 'confirmed')))
    } else {
      const entries: ResumeEntry[] =
        kind === 'entries'
          ? arr(sec.entries).map((e) => {
              const o = obj(e)
              return newEntry(str(o.title), [str(o.subtitle), str(o.location)].filter(Boolean).join(' · '), str(o.date), bullets(o.bullets).map((b) => newUnit(b, 'confirmed')))
            })
          : [newEntry(title, '', '', (kind === 'list' ? bullets(sec.items) : str(sec.text).split('\n').filter((x) => x.trim())).map((b) => newUnit(b, 'confirmed')))]
      s[key].push(...entries)
    }
  }
  s.summary = newUnit(summary.join('\n').trim(), summary.length ? 'confirmed' : 'draft')
  return s
}

/** Resume Forge's Markdown (# name, key: value lines, ## section, ### title | subtitle | date | place, - bullet). */
export function forgeMarkdownToDoc(md: string): ForgeDoc {
  const profile: Record<string, string> = { name: '', headline: '', phone: '', email: '', location: '', website: '', status: '' }
  const KEYS: Record<string, string> = { headline: 'headline', 求职意向: 'headline', 意向: 'headline', phone: 'phone', 电话: 'phone', 手机: 'phone', '电话/微信': 'phone', 微信: 'phone', email: 'email', 邮箱: 'email', location: 'location', 城市: 'location', 地点: 'location', website: 'website', 网站: 'website', 主页: 'website', status: 'status', 到岗状态: 'status', 求职状态: 'status' }
  type Sec = { title: string; kind: 'entries' | 'list' | 'text'; entries: Array<{ title: string; subtitle: string; date: string; location: string; bullets: string[] }>; items: string[]; text: string }
  const sections: Sec[] = []
  let sec: Sec | null = null
  for (const rawLine of md.replace(/\r\n?/g, '\n').split('\n')) {
    const line = rawLine.trim()
    let m: RegExpMatchArray | null
    if (!line) continue
    if ((m = line.match(/^#\s+(.+)$/))) profile.name = m[1].trim()
    else if ((m = line.match(/^##\s+(.+)$/))) sections.push((sec = { title: m[1].trim(), kind: 'list', entries: [], items: [], text: '' }))
    else if ((m = line.match(/^#{3,4}\s+(.+)$/)) && sec) {
      if (line.startsWith('####') && sec.entries.length) sec.entries.at(-1)!.bullets.push(m[1].trim())
      else {
        const [title = '', subtitle = '', date = '', location = ''] = m[1].split('|').map((x) => x.trim())
        sec.kind = 'entries'
        sec.entries.push({ title, subtitle, date, location, bullets: [] })
      }
    } else if ((m = line.match(/^[-*+•]\s+(.*)$/)) && sec) {
      if (sec.entries.length) sec.entries.at(-1)!.bullets.push(m[1].trim())
      else sec.items.push(m[1].trim())
    } else if (!sec && (m = line.match(/^([^:：]{1,12})[:：]\s*(.*)$/)) && (KEYS[m[1].trim().toLowerCase()] ?? KEYS[m[1].trim()])) {
      profile[KEYS[m[1].trim().toLowerCase()] ?? KEYS[m[1].trim()]] = m[2].trim()
    } else if (sec) {
      if (sec.entries.length) sec.entries.at(-1)!.bullets.push(line)
      else if (!sec.items.length) {
        sec.kind = 'text'
        sec.text = sec.text ? `${sec.text}\n${line}` : line
      } else sec.items.push(line)
    }
  }
  return { profile, sections }
}

/** Looks like Forge Markdown (has ## sections) rather than plain résumé text. */
export const isForgeMarkdown = (text: string) => /^##\s+\S/m.test(text) && /^#\s+\S/m.test(text)

/** Reads a chosen file. Plain text files return null: they go through the same parser as pasted text. */
export function readResumeFile(fileName: string, text: string): ImportedResume | 'text' {
  if (/\.json$/i.test(fileName) || /^\s*\{/.test(text)) {
    let raw: unknown
    try {
      raw = JSON.parse(text)
    } catch {
      throw new Error('bad_json')
    }
    const own = parseResumeFile(raw)
    if (own) return { name: own.name, language: own.language, template: own.template, sections: own.sections }
    // A Forge backup can be one résumé, or the whole store { resumes: { id: résumé }, activeId }.
    const store = obj(obj(raw).state ?? raw)
    const candidates = isForgeDoc(raw) ? [raw] : Object.values(obj(store.resumes)).filter(isForgeDoc)
    const doc = (candidates.find((c) => obj(c).id === store.activeId) ?? candidates[0]) as ForgeDoc | undefined
    if (!doc) throw new Error('not_resume')
    return fromForge(doc)
  }
  if (isForgeMarkdown(text)) return fromForge(forgeMarkdownToDoc(text))
  return 'text'
}

function fromForge(doc: ForgeDoc): ImportedResume {
  const sections = forgeToSections(doc)
  const template = obj(doc.style).template === 'modern' ? 'modern' : 'classic'
  const all = [sections.name, sections.summary.text, ...sections.experience.flatMap((e) => [e.heading, ...e.units.map((u) => u.text)])].join(' ')
  return { name: str(doc.name), language: languageOf(all), template, sections, forge: doc }
}

/** Adds an imported résumé to the library as a new base version of the first track. Returns its id. */
export function addImported(lib: ResumeLibrary, r: ImportedResume, fallbackName: string): { library: ResumeLibrary; id: string } {
  const trackId = lib.tracks[0]?.id ?? 'ai-product'
  const version = Math.max(0, ...lib.resumes.filter((x) => x.kind === 'base' && x.trackId === trackId && x.language === r.language).map((x) => x.version)) + 1
  const now = Date.now()
  const resume: ResumeVersion = {
    id: crypto.randomUUID(),
    kind: 'base',
    trackId,
    language: r.language,
    market: '',
    name: r.name.trim() || fallbackName,
    version,
    applicationId: '',
    opportunityId: '',
    baseResumeId: '',
    sections: r.sections,
    template: r.template,
    archived: false,
    ignoredFactIds: [],
    ...(r.forge ? { forge: r.forge, forgeUpdatedAt: now } : {}),
    createdAt: now,
    updatedAt: now,
  }
  return { library: { ...lib, resumes: [...lib.resumes, resume] }, id: resume.id }
}
