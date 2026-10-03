import { createContext, useContext } from 'react'
import type { CoreAnswers, InterviewPlaybook } from '../lib/interviewPlaybook'
import type { InterviewReview } from '../lib/interviewReview'
import type { Interview } from '../lib/interviews'
import type { InterviewLearning } from '../lib/learnings'
import type { PracticeAttempt, PracticeSession, PracticeState } from '../lib/practice'
import type { InterviewQuestion, QuestionInput } from '../lib/questions'
import type { Story } from '../lib/stories'
import type { InterviewAgent } from '../lib/studioAgent'
import type { InterviewTranscript } from '../lib/transcripts'

type Setter<T> = (fn: (prev: T) => T) => void

export type InterviewDraft = Omit<
  Interview,
  'id' | 'createdAt' | 'updatedAt' | 'completedAt' | 'calendarEventId' | 'gamePlan' | 'storyIds' | 'storyNotes' | 'predictedQuestionIds' | 'practiceSessionIds' | 'transcriptId' | 'reviewId' | 'learningIds' | 'recording' | 'prep'
>

/** Where "New Interview" was opened from. */
export interface CreateTarget {
  applicationId?: string
  eventId?: string
}

export interface Schedule {
  date: string
  time: string
  duration: number
}

export interface InterviewContextValue {
  interviews: Interview[]
  stories: Story[]
  setStories: Setter<Story[]>
  questions: InterviewQuestion[]
  setQuestions: Setter<InterviewQuestion[]>
  practice: PracticeState
  transcripts: InterviewTranscript[]
  setTranscripts: Setter<InterviewTranscript[]>
  reviews: InterviewReview[]
  setReviews: Setter<InterviewReview[]>
  learnings: InterviewLearning[]
  setLearnings: Setter<InterviewLearning[]>
  playbook: InterviewPlaybook
  setPlaybook: Setter<InterviewPlaybook>
  coreAnswers: CoreAnswers
  setCoreAnswers: Setter<CoreAnswers>
  agent: InterviewAgent

  createTarget: CreateTarget | null
  openCreate: (target: CreateTarget) => void
  closeCreate: () => void
  /** Creates the interview (and links or creates its calendar event). Call from a click. */
  createInterview: (draft: InterviewDraft, addToCalendar: boolean, linkEventId?: string) => Promise<string>
  updateInterview: (id: string, patch: Partial<Interview>) => void
  /** Moves the linked event in place (never a duplicate), or creates/removes it. */
  setSchedule: (id: string, s: Schedule, inCalendar: boolean) => Promise<void>
  deleteInterview: (id: string, removeEvent: boolean) => Promise<void>
  openInterview: (id: string) => void

  addQuestion: (x: QuestionInput) => string
  /** The open practice session for an interview ('' = general practice), started on first use. */
  ensureSession: (interviewId: string) => string
  openSession: (interviewId: string) => PracticeSession | undefined
  finishSession: (sessionId: string) => void
  addAttempt: (a: Omit<PracticeAttempt, 'id' | 'createdAt' | 'sessionId'>) => PracticeAttempt
  updateAttempt: (id: string, patch: Partial<PracticeAttempt>) => void

  /** Session-only playback URL for a recording; never persisted. */
  recordingUrl: (interviewId: string) => string
  setRecording: (interviewId: string, file: File | null) => void
  deleteTranscript: (transcriptId: string, opts: { review: boolean; questions: boolean }) => void
}

export const InterviewContext = createContext<InterviewContextValue | null>(null)

export function useInterviews(): InterviewContextValue {
  const ctx = useContext(InterviewContext)
  if (!ctx) throw new Error('useInterviews must be used inside <InterviewProvider>')
  return ctx
}
