import type { CareerFact } from '../../lib/careerFacts'
import type { Market } from '../../lib/markets'
import type { Opportunity } from '../../lib/opportunities'
import type { ResumeLang, ResumeTrack, ResumeVersion } from '../../lib/resumes'
import type { SourceKind } from '../../lib/schemas'
import type { StudioState } from '../../lib/studio'
import type { Job, JobInput } from '../../types/job'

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
  /** The language the user chose, else a confident recommendation, else '' (user must decide). */
  language: ResumeLang | ''
  track: ResumeTrack | undefined
  base: ResumeVersion | undefined
  tailored: ResumeVersion | undefined
  /** Career Facts relevant to this job, as "[id] (category · subject) text" lines. */
  factLines: string[]
  relevant: CareerFact[]
  profileNotes: string
  goto: (step: StudioStep) => void
  onOpenLibrary: () => void
}
