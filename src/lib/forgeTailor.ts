// One-click tailoring of an A4-editor résumé (Resume Forge document) to a pasted JD.
//
// Works on a copy: the base résumé is never changed. The AI sees every line of the
// résumé but may only rewrite experience / project bullets and the summary; education
// and skills are context only. Rewrites keep the same facts (see TAILOR_SYSTEM).
import { toForgeDoc, type ForgeDoc } from './forge'
import type { ResumeVersion } from './resumes'
import type { TailorRequest, TailorResult } from './schemas'

interface FBullet {
  text?: string
  kind?: string
  [k: string]: unknown
}
interface FEntry {
  title?: string
  subtitle?: string
  date?: string
  bullets?: FBullet[]
  [k: string]: unknown
}
interface FSection {
  title?: string
  kind?: string
  entries?: FEntry[]
  items?: FBullet[]
  text?: string
  hidden?: boolean
  [k: string]: unknown
}

const sectionsOf = (doc: ForgeDoc): FSection[] => (Array.isArray(doc.sections) ? (doc.sections as FSection[]) : [])

/** Education and skills are facts to keep as written; the AI may not rewrite them. */
const isProtectedSection = (s: FSection) => s.kind === 'list' || /教育|学历|education|skill|技能|语言|language/i.test(s.title ?? '')

/** The résumé as the editor last saved it (or built from the library's sections). */
export const forgeDocOf = (r: ResumeVersion): ForgeDoc => structuredClone(r.forge ?? toForgeDoc(r))

/** Ids are positions in the document: S{section}E{entry}B{bullet}, S{section}I{item}, S{section}T. */
export function forgeTailorInputs(doc: ForgeDoc): Pick<TailorRequest, 'editable' | 'protectedUnits' | 'entries'> {
  const editable: string[] = []
  const protectedUnits: string[] = []
  const experience: string[] = []
  const clip = (t: string) => t.replace(/\s+/g, ' ').trim()
  sectionsOf(doc).forEach((s, si) => {
    if (s.hidden) return
    const where = clip(s.title ?? '')
    const out = isProtectedSection(s) ? protectedUnits : editable
    if (s.kind === 'text' && clip(s.text ?? '')) out.push(`[S${si}T] (${where}) ${clip(s.text ?? '')}`)
    ;(s.items ?? []).forEach((b, ii) => clip(b.text ?? '') && out.push(`[S${si}I${ii}] (${where}) ${clip(b.text ?? '')}`))
    ;(s.entries ?? []).forEach((e, ei) => {
      const head = [e.title, e.subtitle, e.date].map((x) => clip(String(x ?? ''))).filter(Boolean).join(' — ')
      if (!isProtectedSection(s)) experience.push(`[S${si}E${ei}] (${where}) ${head}`)
      ;(e.bullets ?? []).forEach((b, bi) => {
        if (!clip(b.text ?? '')) return
        // Sub-headings inside an entry ("项目一：…") are structure, not content to rewrite.
        ;(b.kind === 'sub' ? protectedUnits : out).push(`[S${si}E${ei}B${bi}] (${where} · ${clip(e.title ?? '')}) ${clip(b.text ?? '')}`)
      })
    })
  })
  return { editable, protectedUnits, entries: { experience, projects: [] } }
}

/**
 * Applies the AI's answer to a copy of the document: rewrites only the lines it was
 * allowed to touch, and reorders entries within each section (never across sections).
 */
export function applyForgeTailor(doc: ForgeDoc, r: TailorResult): { doc: ForgeDoc; rewritten: number } {
  const out = structuredClone(doc)
  const sections = sectionsOf(out)
  const allowed = new Set(forgeTailorInputs(doc).editable.map((l) => l.slice(1, l.indexOf(']'))))
  let rewritten = 0
  for (const w of r.rewrites) {
    const text = w.text.trim()
    if (!text || !allowed.has(w.unitId)) continue
    const m = /^S(\d+)(?:T|I(\d+)|E(\d+)B(\d+))$/.exec(w.unitId)
    const s = m && sections[Number(m[1])]
    if (!m || !s) continue
    if (w.unitId.endsWith('T')) s.text = text
    else if (m[2] !== undefined && s.items?.[Number(m[2])]) s.items[Number(m[2])].text = text
    else if (m[3] !== undefined && s.entries?.[Number(m[3])]?.bullets?.[Number(m[4])]) s.entries[Number(m[3])].bullets![Number(m[4])].text = text
    else continue
    rewritten++
  }
  // Order ids refer to the original positions, so read them before moving anything.
  const order = [...r.experienceOrder, ...r.projectOrder]
  sections.forEach((s, si) => {
    if (!s.entries || s.entries.length < 2 || isProtectedSection(s)) return
    const ranked = order.map((id) => /^S(\d+)E(\d+)$/.exec(id)).filter((m): m is RegExpExecArray => !!m && Number(m[1]) === si).map((m) => Number(m[2]))
    const seen = new Set<number>()
    const idx = [...ranked, ...s.entries.map((_, i) => i)].filter((i) => i < s.entries!.length && !seen.has(i) && seen.add(i))
    s.entries = idx.map((i) => s.entries![i])
  })
  return { doc: out, rewritten }
}

/** A new tailored résumé holding the tailored document and the JD it was tailored to. */
export function makeForgeTailoredCopy(base: ResumeVersion, doc: ForgeDoc, opts: { name: string; jd: string; version: number; company: string; role: string; country: string; applicationId: string; opportunityId: string }): ResumeVersion {
  const now = Date.now()
  return {
    ...base,
    id: crypto.randomUUID(),
    kind: 'tailored',
    name: opts.name,
    version: opts.version,
    applicationId: opts.applicationId,
    opportunityId: opts.opportunityId,
    baseResumeId: base.id,
    company: opts.company,
    role: opts.role,
    country: opts.country,
    archived: false,
    ignoredFactIds: [],
    // Forge keeps the JD as the résumé's target, so its JD match panel works right away.
    forge: { ...doc, name: opts.name, targetJd: opts.jd },
    forgeUpdatedAt: now,
    createdAt: now,
    updatedAt: now,
  }
}

/** Personal details shown in the résumé header (name, contacts, photo and its crop). */
const PROFILE_KEYS = ['name', 'headline', 'phone', 'email', 'location', 'website', 'status', 'photo', 'photoCrop'] as const

/**
 * Copies the header (personal details and photo) of `source` onto `target`, in both the
 * A4 editor's document and the library sections. Nothing else changes.
 */
export function copyProfile(target: ResumeVersion, source: ResumeVersion): ResumeVersion {
  const from = (forgeDocOf(source).profile ?? {}) as Record<string, unknown>
  const doc = forgeDocOf(target)
  const profile = { ...((doc.profile ?? {}) as Record<string, unknown>) }
  for (const k of PROFILE_KEYS) {
    if (from[k] === undefined || from[k] === '') delete profile[k]
    else profile[k] = structuredClone(from[k])
  }
  const now = Date.now()
  return {
    ...target,
    sections: { ...target.sections, name: source.sections.name, contact: source.sections.contact, photo: source.sections.photo },
    forge: { ...doc, profile },
    forgeUpdatedAt: now,
    updatedAt: now,
  }
}
