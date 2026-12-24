// Resume Forge: the A4 résumé editor (github.com/Emmaymmm/resume-forge), bundled as one
// self-contained page at /resume-forge/index.html and shown in an iframe on the same origin.
// The job board sends a résumé in (`rf:load`) and saves Forge's copy back on every change
// (`rf:change`). The Forge copy is kept on the résumé as `forge`, so layout, photo crop and
// wording edits made there survive; the library's structured sections are left untouched.
import { allUnits, contactLines, emptySections, newEntry, newUnit, sectionOrder, sectionTitle, type ResumeSections, type ResumeUnit, type ResumeVersion } from './resumes'

/** Forge's own résumé JSON; stored as-is and only read by Forge. */
export type ForgeDoc = Record<string, unknown>

export const FORGE_SRC = `${import.meta.env.BASE_URL}resume-forge/index.html`

export const forgeUrl = (origin: string) => `${FORGE_SRC}?embed=1&parentOrigin=${encodeURIComponent(origin)}`

/** Hash route for the A4 editor; `jobId` adds that application's JD for keyword matching. */
export const forgeHash = (resumeId: string, jobId = '') => `#forge/${encodeURIComponent(resumeId)}${jobId ? `?job=${encodeURIComponent(jobId)}` : ''}`

const EMAIL = /[^\s|·,;]+@[^\s|·,;]+\.[a-z]{2,}/i
const PHONE = /\+?\d[\d\s()-]{6,}\d/
const URL_RE = /(https?:\/\/\S+|(?:www\.|linkedin\.com|github\.com)\S*)/i

/** Splits the library's free-form contact rows into Forge's profile fields. */
function profileFrom(r: ResumeVersion) {
  const s = r.sections
  const profile = { name: s.name, headline: '', phone: '', email: '', location: '', website: '', status: '', ...(s.photo.startsWith('data:image/') ? { photo: s.photo } : {}) }
  const rest: string[] = []
  for (const part of contactLines(s).flatMap((l) => l.split(/\s+[|·]\s+/))) {
    const p = part.trim()
    if (!p) continue
    if (!profile.email && EMAIL.test(p)) profile.email = p.match(EMAIL)![0]
    else if (!profile.phone && PHONE.test(p) && !URL_RE.test(p)) profile.phone = p
    else if (!profile.website && URL_RE.test(p)) profile.website = p
    else rest.push(p)
  }
  profile.location = rest.join(' · ')
  return profile
}

/** A library résumé as a new Forge document (used until Forge has its own copy). */
export function toForgeDoc(r: ResumeVersion, like?: ForgeDoc): ForgeDoc {
  const s = r.sections
  const sections = sectionOrder(r.template).flatMap((key): ForgeDoc[] => {
    const title = sectionTitle(s, r.language, key)
    if (key === 'summary') return s.summary.text.trim() ? [{ title, kind: 'text', text: s.summary.text.trim() }] : []
    if (key === 'skills') {
      const items = s.skills.map((u) => u.text.trim()).filter(Boolean)
      return items.length ? [{ title, kind: 'list', items }] : []
    }
    const entries = s[key].map((e) => ({ title: e.heading, subtitle: e.subheading, date: e.dates, location: '', bullets: e.units.map((u) => u.text.trim()).filter(Boolean) }))
    return entries.length ? [{ title, kind: 'entries', entries }] : []
  })
  // A tailored copy keeps its base's A4 look and header (contacts, photo, fonts, spacing).
  if (like && like.profile && like.style) return { name: r.name, profile: like.profile, sections, style: like.style }
  return { name: r.name, profile: profileFrom(r), sections, style: { template: r.template === 'modern' ? 'modern' : 'classic' } }
}

let openedInApp = false

/** Opens the A4 editor as a new history entry, so "Back" returns to where it was opened from. */
export function openForge(resumeId: string, jobId = '') {
  openedInApp = true
  location.hash = forgeHash(resumeId, jobId)
}

/** True when the editor was opened from inside the app (rather than a pasted link). */
export const canGoBackFromForge = () => openedInApp

const fstr = (v: unknown) => (typeof v === 'string' ? v : '')
const farr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : [])

/** Which library section a Forge section is, from its title. */
function sectionKind(title: string): 'education' | 'projects' | 'experience' {
  if (/教育|学历|education|academic/i.test(title)) return 'education'
  if (/项目|竞赛|比赛|project|competition|award/i.test(title)) return 'projects'
  return 'experience'
}

/**
 * The A4 editor's copy turned back into library sections, so tailoring starts from what the
 * user actually sees and edits there. Wording (including **bold**) is kept as written.
 */
/**
 * Library sections from an A4 doc. A line whose text matches a unit in `like` (the résumé's library text)
 * keeps that unit's state and fact links, so what the user confirmed or locked there stays protected;
 * every other line starts as a draft, which tailoring may rewrite.
 */
export function fromForgeDoc(doc: ForgeDoc, like?: ResumeSections): ResumeSections {
  const known = new Map<string, ResumeUnit>()
  if (like) for (const u of allUnits(like)) if (u.text.trim()) known.set(norm(u.text), u)
  const s = emptySections()
  const p = (doc.profile && typeof doc.profile === 'object' ? doc.profile : {}) as Record<string, unknown>
  s.name = fstr(p.name).trim()
  s.contact = [[fstr(p.phone), fstr(p.email), fstr(p.location), fstr(p.website)].map((x) => x.trim()).filter(Boolean).join(' | '), fstr(p.status).trim()].filter(Boolean).join('\n')
  if (fstr(p.photo).startsWith('data:image/')) s.photo = fstr(p.photo)
  const unit = (text: string) => {
    const k = known.get(norm(text))
    return newUnit(text.trim(), k?.state ?? 'draft', k?.sourceFactIds ?? [])
  }
  for (const sec of farr(doc.sections)) {
    if (sec.hidden === true) continue
    const title = fstr(sec.title).trim()
    if (sec.kind === 'text') {
      if (!s.summary.text) {
        s.summary = unit(fstr(sec.text))
        if (title) s.titles.summary = title
      } else s.summary = unit(`${s.summary.text}\n${fstr(sec.text)}`)
    } else if (sec.kind === 'list') {
      s.skills.push(...farr(sec.items).map((i) => unit(fstr(i.text))).filter((u) => u.text))
      if (title) s.titles.skills = title
    } else {
      const k = sectionKind(title)
      if (title && !s.titles[k]) s.titles[k] = title
      for (const e of farr(sec.entries)) {
        const heading = fstr(e.title).trim()
        const sub = [fstr(e.subtitle).trim(), fstr(e.location).trim()].filter(Boolean)
        s[k].push(newEntry(heading, sub[0] ?? '', fstr(e.date).trim(), farr(e.bullets).map((b) => unit(fstr(b.text))).filter((u) => u.text)))
      }
    }
  }
  return s
}

/** True when the résumé was edited in the A4 editor after its library text last changed. */
export const forgeIsNewer = (r: ResumeVersion) => !!r.forge && (r.forgeUpdatedAt ?? 0) > r.updatedAt

/** The base's current content: the A4 editor's version when that is newer, else the library text. */
export const currentSections = (r: ResumeVersion): ResumeSections => (forgeIsNewer(r) ? fromForgeDoc(r.forge!, r.sections) : r.sections)

/** Same text, ignoring **bold** marks, link markup and spacing. */
const norm = (t: string) => t.replace(/\*\*/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim().toLowerCase()
