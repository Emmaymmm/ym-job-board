import type { Lang } from '../i18n/context'
import type { Market } from '../lib/markets'
import type { FitAnalysisResult } from '../lib/schemas'
import type { StudioState } from '../lib/studio'
import type { AutoApply } from '../lib/autoApply'

export type StageId =
  | 'wishlist'
  | 'preparing'
  | 'applied'
  | 'oa'
  | 'interviewing'
  | 'offer'
  | 'rejected'

export type FitAnalysis = FitAnalysisResult & { analyzedAt: number }

export interface Job {
  id: string
  company: string
  role: string
  location: string
  salary: string
  link: string
  status: StageId
  /** ISO calendar date, `YYYY-MM-DD`; empty when not yet applied. */
  appliedDate: string
  notes: string
  /** Full job description text, used for AI fit analysis. */
  jd: string
  /** Where the role came from (e.g. "LinkedIn", "Imported"). */
  source: string
  analysis: FitAnalysis | null
  /** Region: 'cn' for mainland China, 'my' for Southeast Asia (every other country). Follows `country`. */
  market: Market
  /** Country the role is based in (English name, e.g. "Singapore"); '' when unknown. Absent on older jobs. */
  country?: string
  /** The Discover opportunity this application was prepared from, if any. */
  opportunityId?: string
  /** Application Studio work for this application (Sprint 3). */
  studio?: StudioState
  /** One-tap apply: tailoring, waiting for review, confirmed for Claude to submit, submitted. */
  autoApply?: AutoApply
  /** Sprint 4 — dates are `YYYY-MM-DD`, only when known (never guessed). */
  followUpDate?: string
  applicationDeadline?: string
  offerDeadline?: string
  /** One lightweight next step, e.g. "Follow up recruiter". */
  nextAction?: string
  /** Calendar events created for the dates above, so they update instead of duplicating. */
  dateEvents?: Partial<Record<'followUp' | 'deadline' | 'offer', string>>
  createdAt: number
  updatedAt: number
}

/** The user-editable fields of a job. */
export type JobInput = Omit<Job, 'id' | 'createdAt' | 'updatedAt'>

export interface StageMeta {
  id: StageId
  label: Record<Lang, string>
  /** Solid pastel swatch, used for the status dot. */
  dot: string
  /** Very light wash, used for chips and drop-target highlights. */
  tint: string
  /** Deeper, readable tone for text on the tint. */
  text: string
}

export type ProfileSectionId = 'basics' | 'education' | 'experience' | 'projects' | 'skills' | 'preferences' | 'answers'

export type Profile = Record<ProfileSectionId, string> & { updatedAt: number }
