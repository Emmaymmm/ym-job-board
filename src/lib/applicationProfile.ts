// Application Profile: the structured, user-confirmed identity data an
// application form asks for (name, contact, education, experience dates).
// Career Facts are free text, so these fields live here — entered or imported
// by the user and confirmed on save — and feed the extension's Autofill Profile.
import { ANSWER_QUESTIONS, type AnswerLibrary } from './answers'
import type { CareerFact } from './careerFacts'
import type { Opportunity } from './opportunities'
import { allUnits, type ResumeLibrary, type ResumeVersion } from './resumes'
import type { Story } from './stories'
import type { Interview } from './interviews'
import type { InterviewRecording } from '../shared/media/recording'
import {
  AUTOFILL_SCHEMA,
  profileHash,
  type AutofillEducation,
  type AutofillExperience,
  type AutofillPersonal,
  type AutofillProfile,
  type Lang,
  type PendingAction,
  type ProfileContent,
} from '../shared/autofill'
import type { Job } from '../types/job'

export interface ApplicationProfile {
  personal: AutofillPersonal
  education: AutofillEducation[]
  experiences: AutofillExperience[]
  /** Confirmed skills for skills fields; never more than the user listed. */
  skills: string[]
  /** When the user last saved (= confirmed) it; 0 = never. */
  confirmedAt: number
}

export const emptyPersonal = (): AutofillPersonal => ({
  firstName: '',
  lastName: '',
  preferredName: '',
  email: '',
  phoneCountryCode: '',
  phoneNumber: '',
  city: '',
  country: '',
  address: '',
  linkedin: '',
  website: '',
  portfolio: '',
  github: '',
})
export const emptyEducation = (): AutofillEducation => ({ school: '', degree: '', major: '', start: '', end: '' })
export const emptyExperience = (): AutofillExperience => ({ company: '', title: '', start: '', end: '', current: false, summary: '' })
export const emptyApplicationProfile = (): ApplicationProfile => ({ personal: emptyPersonal(), education: [], experiences: [], skills: [], confirmedAt: 0 })

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const pick = <T extends object>(base: T, raw: unknown): T => {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return Object.fromEntries(Object.entries(base).map(([k, d]) => [k, typeof d === 'boolean' ? r[k] === true : str(r[k])])) as T
}

export function parseApplicationProfile(raw: unknown): ApplicationProfile {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    personal: pick(emptyPersonal(), r.personal),
    education: Array.isArray(r.education) ? r.education.map((e) => pick(emptyEducation(), e)) : [],
    experiences: Array.isArray(r.experiences) ? r.experiences.map((e) => pick(emptyExperience(), e)) : [],
    skills: Array.isArray(r.skills) ? r.skills.filter((s): s is string => typeof s === 'string' && !!s.trim()) : [],
    confirmedAt: Number(r.confirmedAt) || 0,
  }
}

/** Number of filled personal fields (for "12 confirmed profile fields"). */
export const filledPersonal = (p: AutofillPersonal) => Object.values(p).filter((v) => v.trim()).length

// --- Import from résumé (a prefill the user reviews; nothing is confirmed until saved) ---

const YEAR_MONTH = /((?:19|20)\d{2})(?:[./-](\d{1,2}))?/g
function dateRange(s: string): { start: string; end: string; current: boolean } {
  const found = [...s.matchAll(YEAR_MONTH)].map((m) => (m[2] ? `${m[1]}-${m[2].padStart(2, '0')}` : m[1]))
  const current = /present|now|current|至今|现在/i.test(s)
  return { start: found[0] ?? '', end: current ? '' : (found[1] ?? ''), current }
}

/** Fill only empty fields from a résumé's own text (name, contact line, entries). */
export function prefillFromResume(p: ApplicationProfile, r: ResumeVersion): ApplicationProfile {
  const next: ApplicationProfile = structuredClone(p)
  const s = r.sections
  const set = (k: keyof AutofillPersonal, v: string | undefined) => {
    if (v && !next.personal[k].trim()) next.personal[k] = v.trim()
  }
  if (s.name.trim()) {
    const name = s.name.trim()
    if (/[一-鿿]/.test(name) && !/\s/.test(name)) {
      set('lastName', name.slice(0, 1))
      set('firstName', name.slice(1))
    } else {
      const parts = name.split(/\s+/)
      set('firstName', parts.slice(0, -1).join(' ') || parts[0])
      if (parts.length > 1) set('lastName', parts.at(-1))
    }
  }
  const c = s.contact
  set('email', /[\w.+-]+@[\w-]+\.[\w.-]+/.exec(c)?.[0])
  const phone = /(\+\d{1,3})?[\s-]?(\(?\d[\d\s()-]{6,}\d)/.exec(c)
  if (phone) {
    set('phoneCountryCode', phone[1])
    set('phoneNumber', phone[2])
  }
  set('linkedin', /(?:https?:\/\/)?(?:[\w.]+\.)?linkedin\.com\/[\w/%-]+/i.exec(c)?.[0])
  set('github', /(?:https?:\/\/)?github\.com\/[\w-]+/i.exec(c)?.[0])
  if (!next.education.length)
    next.education = s.education.map((e) => {
      const d = dateRange(e.dates)
      return { school: e.heading, degree: e.subheading, major: '', start: d.start, end: d.end }
    })
  if (!next.experiences.length)
    next.experiences = s.experience.map((e) => {
      const d = dateRange(e.dates)
      return { company: e.heading, title: e.subheading, start: d.start, end: d.end, current: d.current, summary: '' }
    })
  return next
}

/** Skills from confirmed Career Facts (category "skill"), split into single items. */
export function skillsFromFacts(facts: CareerFact[]): string[] {
  return [...new Set(facts.filter((f) => f.category === 'skill').flatMap((f) => f.text.split(/[,，、/;；]| and /).map((x) => x.trim()).filter((x) => x && x.length <= 40)))]
}

// --- Sanitized Autofill Profile -------------------------------------------------

export interface AutofillSources {
  appProfile: ApplicationProfile
  answers: AnswerLibrary
  facts: CareerFact[]
  library: ResumeLibrary
  jobs: Job[]
  opportunities: Opportunity[]
  stories: Story[]
  lang: Lang
  /** Sprint 6B: for the Interview Companion (ids, company, role, round, time, meeting link, recording status). */
  interviews?: Interview[]
  recordings?: InterviewRecording[]
}

const NOT_SUBMITTED = new Set(['wishlist', 'preparing'])
/** Two weeks back: a recording is usually attached the same day, but not always. */
const recentCutoff = () => {
  const d = new Date(Date.now() - 14 * 86_400_000)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * Only what application assistance needs. Excluded on purpose: profile notes,
 * imported documents, transcripts, recordings, reviews, practice, fact proposals,
 * search feedback, application notes and outreach messages.
 */
export function buildProfileContent(x: AutofillSources): ProfileContent {
  const trackName = (id: string) => x.library.tracks.find((t) => t.id === id)?.name ?? id
  const resumes = x.library.resumes.filter((r) => !r.archived && allUnits(r.sections).some((u) => u.text.trim()))
  return {
    schema: AUTOFILL_SCHEMA,
    appLanguage: x.lang,
    personal: x.appProfile.personal,
    education: x.appProfile.education.filter((e) => e.school.trim()),
    experiences: x.appProfile.experiences.filter((e) => e.company.trim()),
    skills: x.appProfile.skills,
    applicationAnswers: ANSWER_QUESTIONS.flatMap((q) => {
      const values = x.answers[q.key]
      return values && Object.values(values).some((v) => v?.trim()) ? [{ key: q.key, kind: q.kind, label: q.label, values }] : []
    }),
    resumeReferences: resumes.map((r) => ({ id: r.id, name: r.name, language: r.language, track: trackName(r.trackId), kind: r.kind, applicationId: r.applicationId, market: r.market, updatedAt: r.updatedAt })),
    applications: x.jobs.map((j) => {
      const opp = j.opportunityId ? x.opportunities.find((o) => o.id === j.opportunityId) : undefined
      const jd = (opp?.jd || j.jd).trim()
      return {
        id: j.id,
        company: j.company,
        role: j.role,
        location: j.location,
        link: j.link,
        sourceUrl: opp?.sourceUrl ?? '',
        status: j.status,
        market: j.market,
        language: j.studio?.language ?? '',
        resumeId: j.studio?.tailoredResumeId || j.studio?.baseResumeId || '',
        jd: NOT_SUBMITTED.has(j.status) ? jd.slice(0, 4000) : '',
      }
    }),
    // Confirmed facts only (proposals live elsewhere and are never synced).
    facts: x.facts.slice(-120).map((f) => ({ id: f.id, category: f.category, subject: f.subject, text: f.text })),
    stories: x.stories.slice(0, 20).map((s) => ({ id: s.id, title: s.title, summary: s.summary, tags: s.tags })),
    // Upcoming and recent interviews only, and only what the companion shows or matches by meeting link.
    interviews: (x.interviews ?? [])
      .filter((i) => i.status !== 'cancelled' && (!i.date || i.date >= recentCutoff()))
      .slice(-40)
      .map((i) => ({ id: i.id, applicationId: i.applicationId, company: i.company, role: i.role, round: i.round, date: i.date, time: i.time, meetingUrl: i.meetingUrl, status: i.status, hasTranscript: !!i.transcriptId, recordings: (x.recordings ?? []).filter((r) => r.interviewId === i.id && r.purpose === 'real_interview').length })),
  }
}

export function buildAutofillProfile(content: ProfileContent): AutofillProfile {
  return { ...content, generatedAt: Date.now(), profileVersion: profileHash(content) }
}

// --- Sync metadata & inbox -----------------------------------------------------

export interface ExtensionSyncMeta {
  /** Hash of the last profile the extension confirmed receiving. */
  syncedVersion: string
  syncedAt: number
  /** Action ids already applied, so a lost acknowledgement never applies twice. */
  processedIds: string[]
}

export function parseSyncMeta(raw: unknown): ExtensionSyncMeta {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return { syncedVersion: str(r.syncedVersion), syncedAt: Number(r.syncedAt) || 0, processedIds: Array.isArray(r.processedIds) ? r.processedIds.filter((x): x is string => typeof x === 'string').slice(-300) : [] }
}

/** Corrections from the extension that need the user's confirmation in the app. */
export type InboxItem = Extract<PendingAction, { kind: 'profile_update' | 'answer_update' }>

export function parseInbox(raw: unknown): InboxItem[] {
  return Array.isArray(raw) ? raw.filter((x): x is InboxItem => !!x && typeof x.id === 'string' && (x.kind === 'profile_update' || x.kind === 'answer_update')) : []
}
