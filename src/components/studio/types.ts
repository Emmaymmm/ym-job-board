import type { CareerFact } from '../../lib/careerFacts'
import type { Market } from '../../lib/markets'
import type { Opportunity } from '../../lib/opportunities'
import type { ResumeLang, ResumeTrack, ResumeVersion } from '../../lib/resumes'
import type { SourceKind } from '../../lib/schemas'
import type { StudioLanguage, StudioState } from '../../lib/studio'
import type { TailorResult } from '../../lib/schemas'
import type { AutoTailorState, TailorKind } from './useTailor'
import type { Job, JobInput } from '../../types/job'

export interface LangResumes {
  bases: ResumeVersion[]
  base: ResumeVersion | undefined
  tailored: ResumeVersion | undefined
}

export type StudioStep = 'overview' | 'jd' | 'resume' | 'materials' | 'review'

/** Everything a Studio step needs, resolved once by the page. */
export interface StudioCtx {
  job: Job
  opp: Opportunity | undefined
  studio: StudioState
  setStudio: (fn: (s: StudioState) => StudioState) => void
  updateJob: (patch: Partial<JobInput>) => void
  /** JD of the linked opportunity, else the application's own. */
  jd: string
  setJd: (jd: string) => void
  market: Market
  source: SourceKind
  /** Only Chinese, only English or both: the user's choice, else the recommendation, else '' (user must decide). */
  choice: StudioLanguage | ''
  /** The résumé languages the choice needs, English first. */
  langs: ResumeLang[]
  /** The language on screen (with both, the one switched to); '' when undecided. */
  language: ResumeLang | ''
  setViewLang: (l: ResumeLang) => void
  track: ResumeTrack | undefined
  /** Base and tailored copy of the language on screen. */
  base: ResumeVersion | undefined
  tailored: ResumeVersion | undefined
  /** Every language's bases, chosen base and tailored copy; each language stands on its own. */
  perLang: Record<ResumeLang, LangResumes>
  /** Career Facts relevant to this job, as "[id] (category · subject) text" lines. */
  factLines: string[]
  relevant: CareerFact[]
  profileNotes: string
  /** Tailor one language's résumé on its own tailored copy (made from that language's base if needed). */
  tailorLang: (l: ResumeLang, kind: TailorKind) => Promise<TailorResult>
  /** Progress of the automatic tailoring that follows the user's approval. */
  autoTailor: AutoTailorState
  goto: (step: StudioStep) => void
  onOpenLibrary: () => void
}
