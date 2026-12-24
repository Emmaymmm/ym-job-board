// Résumé Library. Tracks × languages × versions. Chinese and English résumés
// are independent wording layers over shared Career Facts: nothing here ever
// copies or translates one language into the other.
import type { CareerFact } from './careerFacts'
import type { Market } from './markets'
import type { ParsedResume } from './schemas'
import { withSiteLink } from './siteLink'

export type ResumeLang = 'en' | 'zh'
export const RESUME_LANGS: readonly ResumeLang[] = ['en', 'zh']

/**
 * draft        — new or AI-generated, not yet approved
 * needs_review — a linked Career Fact changed; the wording may need updating
 * confirmed    — reviewed and accepted by the user
 * locked       — wording explicitly finalized; only explicit user actions change it
 */
export type ContentState = 'draft' | 'needs_review' | 'confirmed' | 'locked'
export const CONTENT_STATES: readonly ContentState[] = ['draft', 'needs_review', 'confirmed', 'locked']

/** An AI suggestion kept beside the text, never applied without an explicit action. */
export interface UnitSuggestion {
  text: string
  reason: string
  requirement: string
  source: 'optimize' | 'tailor' | 'fact_update'
  engine: 'ai' | 'demo'
  createdAt: number
}

/** The smallest editable piece of a résumé: a bullet, the summary, a skills line. */
export interface ResumeUnit {
  id: string
  text: string
  state: ContentState
  sourceFactIds: string[]
  suggestion: UnitSuggestion | null
  /** Set when a linked fact changed while the unit was locked: "Update available". */
  factChangedAt: number
  /** For tailored copies: the base-résumé unit this was copied from ("Apply Improvement to Base"). */
  originId: string
  updatedAt: number
}

export interface ResumeEntry {
  id: string
  /** Company / project / school. */
  heading: string
  /** Role / degree. */
  subheading: string
  dates: string
  units: ResumeUnit[]
}

export interface ResumeSections {
  name: string
  /** One line per row of contact details. */
  contact: string
  /** Optional head-shot as a JPEG data URL. Printed by the Classic template only. */
  photo: string
  /** Printed section headings the user renamed (e.g. 实习经历); missing keys use the defaults. */
  titles: Partial<Record<SectionKey, string>>
  summary: ResumeUnit
  experience: ResumeEntry[]
  projects: ResumeEntry[]
  education: ResumeEntry[]
  skills: ResumeUnit[]
}

export type EntrySection = 'experience' | 'projects' | 'education'
export const ENTRY_SECTIONS: readonly EntrySection[] = ['experience', 'projects', 'education']
export type SectionKey = 'summary' | EntrySection | 'skills'
export const SECTION_KEYS: readonly SectionKey[] = ['summary', 'experience', 'projects', 'education', 'skills']

/**
 * classic — single column, centered name, rules under headings, "➤" bullets, optional photo
 *           (the common Chinese campus-recruitment layout)
 * modern  — the original clean sans-serif layout
 */
export type ResumeTemplate = 'classic' | 'modern'
export const RESUME_TEMPLATES: readonly ResumeTemplate[] = ['classic', 'modern']

/** The order sections are printed (and edited) in. Classic puts education first. */
export const sectionOrder = (template: ResumeTemplate): readonly SectionKey[] =>
  template === 'classic' ? ['summary', 'education', 'experience', 'projects', 'skills'] : SECTION_KEYS

export const DEFAULT_TITLES: Record<ResumeLang, Record<SectionKey, string>> = {
  en: { summary: 'Summary', experience: 'Experience', projects: 'Projects', education: 'Education', skills: 'Skills' },
  zh: { summary: '个人总结', experience: '工作经历', projects: '项目经历', education: '教育背景', skills: '专业技能' },
}

export const sectionTitle = (s: ResumeSections, lang: ResumeLang, key: SectionKey) => s.titles[key]?.trim() || DEFAULT_TITLES[lang][key]

/** Contact rows, blank lines dropped. */
export const contactLines = (s: ResumeSections) =>
  s.contact
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)

export interface ResumeTrack {
  id: string
  name: string
  description: string
  /** Words that suggest this track for a JD (used by demo track recommendation). */
  keywords: string[]
  builtin: boolean
}

export interface ResumeVersion {
  id: string
  kind: 'base' | 'tailored'
  trackId: string
  language: ResumeLang
  market: Market | ''
  name: string
  version: number
  /** Tailored copies only. */
  applicationId: string
  opportunityId: string
  baseResumeId: string
  /** The job a tailored copy is for; missing on copies made before these were stored. */
  company?: string
  role?: string
  /** English country name, e.g. "Singapore". */
  country?: string
  sections: ResumeSections
  template: ResumeTemplate
  archived: boolean
  /** Facts the user chose not to include in this résumé ("Ignore for This Resume"). */
  ignoredFactIds: string[]
  /** This résumé as edited in the A4 editor (Resume Forge's own JSON), once opened there. */
  forge?: Record<string, unknown>
  /** When `forge` was last saved. */
  forgeUpdatedAt?: number
  createdAt: number
  updatedAt: number
}

export interface ResumeLibrary {
  tracks: ResumeTrack[]
  resumes: ResumeVersion[]
  /**
   * The main base résumé per language: every tailored résumé in that language starts from it,
   * whatever the job's track. The base itself is never changed by tailoring.
   */
  primary: Partial<Record<ResumeLang, string>>
}

/** The main base résumé of a language, if it is still there and not archived. */
export const primaryBase = (lib: ResumeLibrary, l: ResumeLang) => lib.resumes.find((r) => r.id === lib.primary[l] && r.kind === 'base' && !r.archived)

export const DEFAULT_TRACKS: ResumeTrack[] = [
  {
    id: 'ai-product',
    name: 'AI Product',
    description: 'Product thinking, AI product projects, user and data insight.',
    keywords: ['product', 'roadmap', 'user', 'requirement', 'prd', '产品', '需求', '用户', 'ai产品', '产品经理', '运营'],
    builtin: true,
  },
  {
    id: 'fde',
    name: 'FDE / AI Solutions',
    description: 'Implementation, client problem-solving, solution delivery.',
    keywords: ['solution', 'implementation', 'deploy', 'client', 'customer', 'consult', 'fde', 'forward deployed', 'stakeholder', '解决方案', '实施', '客户', '交付', '售前', '顾问'],
    builtin: true,
  },
]

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const isState = (v: unknown): v is ContentState => (CONTENT_STATES as readonly unknown[]).includes(v)

export function newUnit(text = '', state: ContentState = 'draft', sourceFactIds: string[] = []): ResumeUnit {
  return { id: crypto.randomUUID(), text, state, sourceFactIds, suggestion: null, factChangedAt: 0, originId: '', updatedAt: Date.now() }
}

export function newEntry(heading = '', subheading = '', dates = '', units: ResumeUnit[] = []): ResumeEntry {
  return { id: crypto.randomUUID(), heading, subheading, dates, units }
}

export const emptySections = (): ResumeSections => ({ name: '', contact: '', photo: '', titles: {}, summary: newUnit(), experience: [], projects: [], education: [], skills: [] })

const isPhoto = (v: unknown): v is string => typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(v)

function parseTitles(raw: unknown): ResumeSections['titles'] {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const out: ResumeSections['titles'] = {}
  for (const k of SECTION_KEYS) if (typeof r[k] === 'string' && r[k].trim()) out[k] = r[k]
  return out
}

function parseUnit(raw: unknown): ResumeUnit {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const s = r.suggestion as Record<string, unknown> | null | undefined
  return {
    id: typeof r.id === 'string' ? r.id : crypto.randomUUID(),
    text: str(r.text),
    state: isState(r.state) ? r.state : 'draft',
    sourceFactIds: Array.isArray(r.sourceFactIds) ? r.sourceFactIds.filter((x): x is string => typeof x === 'string') : [],
    suggestion:
      s && typeof s.text === 'string'
        ? {
            text: s.text,
            reason: str(s.reason),
            requirement: str(s.requirement),
            source: s.source === 'tailor' || s.source === 'fact_update' ? s.source : 'optimize',
            engine: s.engine === 'demo' ? 'demo' : 'ai',
            createdAt: Number(s.createdAt) || Date.now(),
          }
        : null,
    factChangedAt: Number(r.factChangedAt) || 0,
    originId: str(r.originId),
    updatedAt: Number(r.updatedAt) || Date.now(),
  }
}

function parseEntry(raw: unknown): ResumeEntry {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    id: typeof r.id === 'string' ? r.id : crypto.randomUUID(),
    heading: str(r.heading),
    subheading: str(r.subheading),
    dates: str(r.dates),
    units: Array.isArray(r.units) ? r.units.map(parseUnit) : [],
  }
}

export function parseSections(raw: unknown): ResumeSections {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const list = (v: unknown) => (Array.isArray(v) ? v.map(parseEntry) : [])
  return {
    name: str(r.name),
    contact: str(r.contact),
    photo: isPhoto(r.photo) ? r.photo : '',
    titles: parseTitles(r.titles),
    summary: parseUnit(r.summary),
    experience: list(r.experience),
    projects: list(r.projects),
    education: list(r.education),
    skills: Array.isArray(r.skills) ? r.skills.map(parseUnit) : [],
  }
}

export function parseResumeLibrary(raw: unknown): ResumeLibrary {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const tracks: ResumeTrack[] = Array.isArray(r.tracks)
    ? r.tracks.flatMap((t) =>
        t && typeof t.id === 'string' && str(t.name)
          ? [{ id: t.id, name: str(t.name), description: str(t.description), keywords: Array.isArray(t.keywords) ? t.keywords.filter((k: unknown): k is string => typeof k === 'string') : [], builtin: t.builtin === true }]
          : [],
      )
    : []
  // Built-in tracks are always present (the user may rename them).
  for (const d of DEFAULT_TRACKS) if (!tracks.some((t) => t.id === d.id)) tracks.push(d)
  const resumes: ResumeVersion[] = Array.isArray(r.resumes)
    ? r.resumes.flatMap((v) =>
        v && typeof v.id === 'string' && typeof v.trackId === 'string' && (v.language === 'en' || v.language === 'zh')
          ? [
              {
                id: v.id,
                kind: v.kind === 'tailored' ? 'tailored' : 'base',
                trackId: v.trackId,
                language: v.language,
                market: v.market === 'cn' || v.market === 'my' ? v.market : '',
                name: str(v.name),
                version: Number(v.version) || 1,
                applicationId: str(v.applicationId),
                opportunityId: str(v.opportunityId),
                baseResumeId: str(v.baseResumeId),
                ...(typeof v.company === 'string' ? { company: v.company } : {}),
                ...(typeof v.role === 'string' ? { role: v.role } : {}),
                ...(typeof v.country === 'string' ? { country: v.country } : {}),
                sections: parseSections(v.sections),
                template: v.template === 'modern' ? 'modern' : 'classic',
                archived: v.archived === true,
                ignoredFactIds: Array.isArray(v.ignoredFactIds) ? v.ignoredFactIds.filter((x: unknown): x is string => typeof x === 'string') : [],
                ...(v.forge && typeof v.forge === 'object' && Array.isArray(v.forge.sections) ? { forge: v.forge as Record<string, unknown>, forgeUpdatedAt: Number(v.forgeUpdatedAt) || 0 } : {}),
                createdAt: Number(v.createdAt) || Date.now(),
                updatedAt: Number(v.updatedAt) || Date.now(),
              } satisfies ResumeVersion,
            ]
          : [],
      )
    : []
  // The main base per language: as saved, else the only base résumé in use for that language.
  const saved = (r.primary && typeof r.primary === 'object' ? r.primary : {}) as Record<string, unknown>
  const primary: Partial<Record<ResumeLang, string>> = {}
  for (const l of RESUME_LANGS) {
    const active = resumes.filter((v) => v.kind === 'base' && !v.archived && v.language === l)
    const id = typeof saved[l] === 'string' && active.some((v) => v.id === saved[l]) ? (saved[l] as string) : active.length === 1 ? active[0].id : ''
    if (id) primary[l] = id
  }
  // Every résumé carries the personal website link (added where missing, nothing removed).
  return { tracks, resumes: resumes.map(withSiteLink), primary }
}

// --- Traversal ---------------------------------------------------------

export function allUnits(s: ResumeSections): ResumeUnit[] {
  return [s.summary, ...ENTRY_SECTIONS.flatMap((k) => s[k].flatMap((e) => e.units)), ...s.skills]
}

/** Apply `fn` to the unit with this id; everything else is returned unchanged. */
export function mapUnit(s: ResumeSections, unitId: string, fn: (u: ResumeUnit) => ResumeUnit): ResumeSections {
  const m = (u: ResumeUnit) => (u.id === unitId ? fn(u) : u)
  return {
    ...s,
    summary: m(s.summary),
    experience: s.experience.map((e) => ({ ...e, units: e.units.map(m) })),
    projects: s.projects.map((e) => ({ ...e, units: e.units.map(m) })),
    education: s.education.map((e) => ({ ...e, units: e.units.map(m) })),
    skills: s.skills.map(m),
  }
}

export const findUnit = (s: ResumeSections, unitId: string) => allUnits(s).find((u) => u.id === unitId)

/** Deep copy with fresh ids — wording, states and fact links are kept. Used for tailored copies and new versions. */
export function cloneSections(s: ResumeSections): ResumeSections {
  const u = (x: ResumeUnit): ResumeUnit => ({ ...x, id: crypto.randomUUID(), suggestion: null, originId: x.id })
  const e = (x: ResumeEntry): ResumeEntry => ({ ...x, id: crypto.randomUUID(), units: x.units.map(u) })
  return { ...s, summary: u(s.summary), experience: s.experience.map(e), projects: s.projects.map(e), education: s.education.map(e), skills: s.skills.map(u) }
}

/** May the system (AI, tailoring, fact updates) change this unit's text without an explicit user action? */
export const isProtected = (u: ResumeUnit) => u.state === 'confirmed' || u.state === 'locked'

// --- Update status -------------------------------------------------------

/**
 * Facts confirmed individually (not bulk-extracted) that this base résumé
 * doesn't represent and the user hasn't ignored. These are "Update Available"
 * prompts; nothing is changed automatically.
 */
export function newFactsFor(resume: ResumeVersion, facts: CareerFact[]): CareerFact[] {
  if (resume.kind !== 'base' || resume.archived) return []
  const linked = new Set(allUnits(resume.sections).flatMap((u) => u.sourceFactIds))
  return facts.filter(
    (f) =>
      f.origin !== 'profile_extract' &&
      f.createdAt > resume.createdAt &&
      (!f.trackHint || f.trackHint === resume.trackId) &&
      !linked.has(f.id) &&
      !resume.ignoredFactIds.includes(f.id),
  )
}

export type ResumeStatus = 'up_to_date' | 'needs_review' | 'update_available' | 'locked'

export function resumeStatus(resume: ResumeVersion, facts: CareerFact[]): ResumeStatus {
  const units = allUnits(resume.sections).filter((u) => u.text.trim())
  if (units.some((u) => u.state === 'needs_review' || u.factChangedAt)) return 'needs_review'
  if (newFactsFor(resume, facts).length) return 'update_available'
  if (units.length && units.every((u) => u.state === 'locked')) return 'locked'
  return 'up_to_date'
}

/**
 * A linked fact changed (a factual change, not a wording one): flag the units
 * that cite it. Text is never touched; locked units only get an indicator.
 */
export function flagFactChange(lib: ResumeLibrary, factId: string): ResumeLibrary {
  const now = Date.now()
  return {
    ...lib,
    resumes: lib.resumes.map((r) => {
      const hits = allUnits(r.sections).filter((u) => u.sourceFactIds.includes(factId))
      if (!hits.length) return r
      let sections = r.sections
      for (const u of hits) sections = mapUnit(sections, u.id, (x) => (x.state === 'locked' ? { ...x, factChangedAt: now } : { ...x, state: 'needs_review' }))
      return { ...r, sections, updatedAt: now }
    }),
  }
}

/** "Company — Role", shown in the library; language and country are shown beside it. */
export const tailoredName = (company: string, role: string) => [company, role].map((x) => x.trim()).filter(Boolean).join(' — ')

/** True when this application also has a résumé in the other language, so the file names need ENG / CN. */
export const hasOtherLanguage = (r: ResumeVersion, all: ResumeVersion[]) =>
  r.kind === 'tailored' && !!r.applicationId && all.some((x) => x.kind === 'tailored' && !x.archived && x.applicationId === r.applicationId && x.language !== r.language)

/** Plain text, for copying and for AI context. */
export function sectionsToText(s: ResumeSections, lang: ResumeLang): string {
  const h = lang === 'zh' ? { summary: '个人总结', experience: '工作经历', projects: '项目经历', education: '教育背景', skills: '技能' } : { summary: 'Summary', experience: 'Experience', projects: 'Projects', education: 'Education', skills: 'Skills' }
  const out: string[] = []
  if (s.name) out.push(s.name)
  if (s.contact) out.push(s.contact)
  if (s.summary.text.trim()) out.push('', h.summary, s.summary.text.trim())
  for (const k of ENTRY_SECTIONS) {
    if (!s[k].length) continue
    out.push('', h[k])
    for (const e of s[k]) {
      out.push([e.heading, e.subheading, e.dates].filter(Boolean).join(' | '))
      for (const u of e.units) if (u.text.trim()) out.push(`- ${u.text.trim()}`)
    }
  }
  if (s.skills.some((u) => u.text.trim())) out.push('', h.skills, ...s.skills.filter((u) => u.text.trim()).map((u) => u.text.trim()))
  return out.join('\n').trim()
}

/** Where a fact's bullet belongs: an entry with the fact's subject (created if missing), or Skills. */
export function addUnitForFact(s: ResumeSections, fact: CareerFact, unit: ResumeUnit): ResumeSections {
  if (fact.category === 'skill') return { ...s, skills: [...s.skills, unit] }
  const key: EntrySection = fact.category === 'project' ? 'projects' : fact.category === 'education' ? 'education' : 'experience'
  const subject = fact.subject.trim()
  const i = s[key].findIndex((e) => subject && e.heading.trim().toLowerCase() === subject.toLowerCase())
  if (i >= 0) return { ...s, [key]: s[key].map((e, j) => (j === i ? { ...e, units: [...e.units, unit] } : e)) }
  return { ...s, [key]: [...s[key], newEntry(subject, '', '', [unit])] }
}

/** Reorder entries by id; ids not listed keep their relative order at the end. */
export function reorderEntries(entries: ResumeEntry[], ids: string[]): ResumeEntry[] {
  const rank = new Map(ids.map((id, i) => [id, i]))
  return [...entries].sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9))
}

// --- Résumé files (.json) ------------------------------------------------
// A portable copy of one résumé: what you see in the editor, nothing else.

export const RESUME_FILE_FORMAT = 'ym-resume'

export interface ResumeFile {
  format: typeof RESUME_FILE_FORMAT
  version: 1
  language: ResumeLang
  name: string
  template: ResumeTemplate
  sections: ResumeSections
}

export const resumeToFile = (r: ResumeVersion): ResumeFile => ({ format: RESUME_FILE_FORMAT, version: 1, language: r.language, name: r.name, template: r.template, sections: r.sections })

/**
 * Reads a résumé file. Imported wording is the user's own, so units without a
 * state start confirmed. Returns null when the file isn't a résumé file.
 */
export function parseResumeFile(raw: unknown): Omit<ResumeFile, 'format' | 'version'> | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (r.format !== RESUME_FILE_FORMAT || !r.sections || typeof r.sections !== 'object') return null
  const confirm = (u: unknown) => (u && typeof u === 'object' && !('state' in u) ? { ...u, state: 'confirmed' } : u)
  const s = r.sections as Record<string, unknown>
  const entries = (v: unknown) => (Array.isArray(v) ? v.map((e) => (e && typeof e === 'object' ? { ...e, units: Array.isArray((e as { units?: unknown }).units) ? (e as { units: unknown[] }).units.map(confirm) : [] } : e)) : v)
  const sections = parseSections({
    ...s,
    summary: confirm(s.summary),
    experience: entries(s.experience),
    projects: entries(s.projects),
    education: entries(s.education),
    skills: Array.isArray(s.skills) ? s.skills.map(confirm) : s.skills,
  })
  return {
    language: r.language === 'zh' ? 'zh' : 'en',
    name: str(r.name),
    template: r.template === 'modern' ? 'modern' : 'classic',
    sections,
  }
}

/** Imported text is the user's own existing wording, so it starts confirmed. */
export function sectionsFromParsed(p: ParsedResume): ResumeSections {
  const entries = (list: ParsedResume['experience']) => list.map((e) => newEntry(e.heading, e.subheading, e.dates, e.bullets.map((b) => newUnit(b.text, 'confirmed', b.factIds))))
  return {
    name: p.name,
    contact: p.contact,
    photo: '',
    titles: {},
    summary: newUnit(p.summary, p.summary ? 'confirmed' : 'draft'),
    experience: entries(p.experience),
    projects: entries(p.projects),
    education: entries(p.education),
    skills: p.skills.filter(Boolean).map((s) => newUnit(s, 'confirmed')),
  }
}

