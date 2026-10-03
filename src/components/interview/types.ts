import type { Schedule } from '../../interview/context'
import type { CareerFact } from '../../lib/careerFacts'
import type { Interview } from '../../lib/interviews'
import type { Opportunity } from '../../lib/opportunities'
import type { ResumeVersion } from '../../lib/resumes'
import type { InterviewBrief } from '../../lib/schemas'
import type { Story } from '../../lib/stories'
import type { InterviewQuestion } from '../../lib/questions'
import type { Job } from '../../types/job'

export type WorkspaceSection = 'overview' | 'plan' | 'stories' | 'practice' | 'transcript' | 'review' | 'questions'
export const SECTIONS: readonly WorkspaceSection[] = ['overview', 'plan', 'stories', 'practice', 'transcript', 'review', 'questions']

/** Everything a workspace section needs, resolved once by the page. */
export interface WorkspaceCtx {
  iv: Interview
  job: Job | undefined
  opp: Opportunity | undefined
  /** JD of the linked opportunity, else the application's own (never copied into the interview). */
  jd: string
  resume: ResumeVersion | undefined
  schedule: Schedule
  past: boolean
  /** Language for AI output: the interview's, or the interface language when mixed. */
  replyLang: 'en' | 'zh'
  brief: InterviewBrief
  /** Role words + JD keywords, for the role-connection check. */
  keywords: string[]
  /** Career Facts relevant to this role (focused AI context). */
  relevantFacts: CareerFact[]
  /** Story Bank stories selected for this interview, in order. */
  selectedStories: Story[]
  /** Questions in the bank that belong to this interview. */
  questions: InterviewQuestion[]
  update: (patch: Partial<Interview>) => void
  goto: (section: WorkspaceSection, questionId?: string) => void
  focusQuestionId: string
  openStory: (id: string | null, opts?: { tab?: 'details' | 'deepdive' | 'answers'; initial?: Partial<Story> }) => void
}
