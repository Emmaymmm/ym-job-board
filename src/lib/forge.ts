// Resume Forge: the A4 résumé editor (github.com/Emmaymmm/resume-forge), bundled as one
// self-contained page at /resume-forge/index.html and shown in an iframe on the same origin.
// The job board sends a résumé in (`rf:load`) and saves Forge's copy back on every change
// (`rf:change`). The Forge copy is kept on the résumé as `forge`, so layout, photo crop and
// wording edits made there survive; the library's structured sections are left untouched.
import { contactLines, sectionOrder, sectionTitle, type ResumeVersion } from './resumes'

/** Forge's own résumé JSON; stored as-is and only read by Forge. */
export type ForgeDoc = Record<string, unknown>

export const FORGE_SRC = `${import.meta.env.BASE_URL}resume-forge/index.html`

// ui=minimal hides Forge's own Import and Settings menus: résumés come in through the board's one import.
export const forgeUrl = (origin: string) => `${FORGE_SRC}?embed=1&ui=minimal&parentOrigin=${encodeURIComponent(origin)}`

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
export function toForgeDoc(r: ResumeVersion): ForgeDoc {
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
