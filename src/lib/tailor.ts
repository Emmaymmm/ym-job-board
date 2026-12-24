// Tailoring: always works on a tailored copy, never the base résumé, and never
// rewrites confirmed or locked units. In a new copy, lines confirmed on the base start as drafts
// (so each copy can be rewritten for its JD); locked lines stay locked.
import type { Market } from './markets'
import { allUnits, cloneSections, ENTRY_SECTIONS, findUnit, isProtected, mapUnit, reorderEntries, tailoredName, type ResumeSections, type ResumeVersion } from './resumes'
import type { TailorRequest, TailorResult } from './schemas'
import { currentSections } from './forge'

const SECTION_NAME: Record<string, string> = { experience: 'Experience', projects: 'Projects', education: 'Education' }

/** Request lines: "[unitId] (section · entry) text (facts: id, id)". */
export function tailorInputs(s: ResumeSections): Pick<TailorRequest, 'editable' | 'protectedUnits' | 'entries'> {
  const line = (id: string, where: string, text: string, facts: string[]) => `[${id}] (${where}) ${text}${facts.length ? ` (facts: ${facts.join(', ')})` : ''}`
  const editable: string[] = []
  const protectedUnits: string[] = []
  const push = (u: ResumeSections['summary'], where: string) => {
    if (!u.text.trim()) return
    ;(isProtected(u) ? protectedUnits : editable).push(line(u.id, where, u.text, u.sourceFactIds))
  }
  push(s.summary, 'Summary')
  for (const k of ENTRY_SECTIONS) for (const e of s[k]) for (const u of e.units) push(u, `${SECTION_NAME[k]} · ${e.heading}`)
  for (const u of s.skills) push(u, 'Skills')
  return {
    editable,
    protectedUnits,
    entries: {
      experience: s.experience.map((e) => `[${e.id}] ${[e.heading, e.subheading, e.dates].filter(Boolean).join(' — ')}`),
      projects: s.projects.map((e) => `[${e.id}] ${[e.heading, e.subheading].filter(Boolean).join(' — ')}`),
    },
  }
}

/** Only rewrites of units that exist and aren't protected survive. */
const validRewrites = (s: ResumeSections, r: TailorResult) =>
  r.rewrites.filter((w) => {
    const u = findUnit(s, w.unitId)
    return u && !isProtected(u) && w.text.trim() && w.text.trim() !== u.text.trim()
  })

/** Quick Tailor: reorder, and write suggested wording into editable units as drafts. */
export function applyQuick(s: ResumeSections, r: TailorResult): ResumeSections {
  const moved = moveEntries(s, r.sectionMoves ?? [])
  let out: ResumeSections = { ...moved, experience: reorderEntries(moved.experience, r.experienceOrder), projects: reorderEntries(moved.projects, r.projectOrder) }
  for (const w of validRewrites(s, r)) out = mapUnit(out, w.unitId, (u) => ({ ...u, text: w.text.trim(), state: 'draft', suggestion: null, updatedAt: Date.now() }))
  return out
}

/** Guided Tailor: attach suggestions for review; nothing changes until accepted. */
export function attachGuided(s: ResumeSections, r: TailorResult, engine: 'ai' | 'demo'): ResumeSections {
  let out = s
  for (const w of validRewrites(s, r))
    out = mapUnit(out, w.unitId, (u) => ({ ...u, suggestion: { text: w.text.trim(), reason: w.reason, requirement: w.requirement, source: 'tailor', engine, createdAt: Date.now() } }))
  return out
}

export const pendingTailor = (s: ResumeSections) => allUnits(s).filter((u) => u.suggestion?.source === 'tailor')

export function makeTailoredCopy(base: ResumeVersion, opts: { company: string; role: string; country: string; applicationId: string; opportunityId: string; market: Market; version: number }): ResumeVersion {
  const now = Date.now()
  // Start from what the user sees in the A4 editor when that is newer than the library text.
  const sections = cloneSections(currentSections(base))
  for (const u of allUnits(sections)) if (u.state === 'confirmed') u.state = 'draft'
  if (opts.country === 'Singapore') sections.contact = withoutPlace(sections.contact, /shanghai|上海/i)
  return {
    ...base,
    id: crypto.randomUUID(),
    kind: 'tailored',
    market: opts.market,
    name: tailoredName(opts.company, opts.role) + (opts.version > 1 ? ` (${opts.version})` : ''),
    version: opts.version,
    applicationId: opts.applicationId,
    opportunityId: opts.opportunityId,
    baseResumeId: base.id,
    company: opts.company,
    role: opts.role,
    country: opts.country,
    sections,
    // The copy gets its own A4 layout, built from its tailored text (the base's layout style is reused on opening).
    forge: undefined,
    forgeUpdatedAt: undefined,
    archived: false,
    ignoredFactIds: [],
    createdAt: now,
    updatedAt: now,
  }
}

/**
 * Drops one place from the header's location (e.g. Shanghai on a Singapore application):
 * "Malaysia; Shanghai,China; Amsterdam" → "Malaysia; Amsterdam". Other contact parts stay.
 */
export function withoutPlace(contact: string, place: RegExp): string {
  return contact
    .split('\n')
    .map((line) =>
      line
        .split(/\s+\|\s+/)
        .map((part) => (place.test(part) ? part.split(/\s*[;；·]\s*/).filter((x) => !place.test(x)).join('; ') : part))
        .filter((part) => part.trim())
        .join(' | '),
    )
    .filter((line) => line.trim())
    .join('\n')
}

/** Moves whole entries between Projects and Experience (e.g. contract work for a Singapore job); units keep their ids. */
export function moveEntries(s: ResumeSections, moves: NonNullable<TailorResult['sectionMoves']>): ResumeSections {
  let out = s
  for (const m of moves) {
    const from = m.to === 'experience' ? 'projects' : 'experience'
    const e = out[from].find((x) => x.id === m.entryId)
    if (!e) continue
    out = { ...out, [from]: out[from].filter((x) => x.id !== e.id), [m.to]: [...out[m.to], { ...e, subheading: m.subheading.trim() || e.subheading }] }
  }
  return out
}
