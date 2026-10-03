import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useCalendar } from '../calendar/context'
import { useCareer } from '../career/context'
import { usePersistentState } from '../hooks/usePersistentState'
import type { EventInput } from '../lib/events'
import { parseCoreAnswers, parseInterviewPlaybook } from '../lib/interviewPlaybook'
import { parseReviews } from '../lib/interviewReview'
import { emptyPrep, parseInterviews, type Interview } from '../lib/interviews'
import { parseLearnings } from '../lib/learnings'
import { parsePractice, type PracticeAttempt } from '../lib/practice'
import { parseQuestions, upsertQuestion } from '../lib/questions'
import {
  CORE_ANSWERS_KEY,
  INTERVIEW_PLAYBOOK_KEY,
  INTERVIEWS_KEY,
  LEARNINGS_KEY,
  PRACTICE_KEY,
  QUESTIONS_KEY,
  REVIEWS_KEY,
  STORIES_KEY,
  TRANSCRIPTS_KEY,
} from '../lib/storage'
import { parseStories } from '../lib/stories'
import { interviewAgents } from '../lib/studioAgent'
import { parseTranscripts } from '../lib/transcripts'
import { InterviewContext, type CreateTarget, type InterviewContextValue } from './context'

/** Interview Intelligence state: interviews, Story Bank, Question Bank, practice, transcripts, reviews, learnings. */
export function InterviewProvider({ children }: { children: ReactNode }) {
  const { mode } = useCareer()
  const { events, saveEvent, deleteEvent, settings } = useCalendar()
  const [interviews, setInterviews] = usePersistentState(INTERVIEWS_KEY, parseInterviews)
  const [stories, setStories] = usePersistentState(STORIES_KEY, parseStories)
  const [questions, setQuestions] = usePersistentState(QUESTIONS_KEY, parseQuestions)
  const [practice, setPractice] = usePersistentState(PRACTICE_KEY, parsePractice)
  const [transcripts, setTranscripts] = usePersistentState(TRANSCRIPTS_KEY, parseTranscripts)
  const [reviews, setReviews] = usePersistentState(REVIEWS_KEY, parseReviews)
  const [learnings, setLearnings] = usePersistentState(LEARNINGS_KEY, parseLearnings)
  const [playbook, setPlaybook] = usePersistentState(INTERVIEW_PLAYBOOK_KEY, parseInterviewPlaybook)
  const [coreAnswers, setCoreAnswers] = usePersistentState(CORE_ANSWERS_KEY, parseCoreAnswers)
  const [createTarget, setCreateTarget] = useState<CreateTarget | null>(null)
  // Recordings stay in memory for this session only (object URLs), never in storage.
  const recordings = useRef(new Map<string, string>())
  const [, bump] = useState(0)

  const updateInterview = useCallback<InterviewContextValue['updateInterview']>(
    (id, patch) => setInterviews((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch, updatedAt: Date.now() } : i))),
    [setInterviews],
  )

  // The linked event is the source of truth for date/time: keep the interview's copy in step
  // (e.g. after the event is moved in the Calendar), so it survives the event being deleted.
  useEffect(() => {
    const stale = interviews.filter((i) => {
      const e = i.calendarEventId && events.find((x) => x.id === i.calendarEventId)
      return e && (e.date !== i.date || e.time !== i.time || e.duration !== i.durationMinutes)
    })
    if (!stale.length) return
    setInterviews((prev) =>
      prev.map((i) => {
        const e = i.calendarEventId ? events.find((x) => x.id === i.calendarEventId) : undefined
        return e && stale.some((s) => s.id === i.id) ? { ...i, date: e.date, time: e.time, durationMinutes: e.duration } : i
      }),
    )
  }, [events, interviews, setInterviews])

  const eventInput = useCallback(
    (iv: Pick<Interview, 'id' | 'company' | 'role' | 'market' | 'applicationId' | 'meetingUrl' | 'interviewType'>, date: string, time: string, duration: number, base?: EventInput): EventInput => ({
      type: base?.type ?? (iv.interviewType === 'recruiter' ? 'call' : 'interview'),
      title: base?.title ?? '',
      date,
      time,
      duration,
      jobId: iv.applicationId || base?.jobId || '',
      company: iv.company,
      role: iv.role,
      market: iv.market,
      goalId: '',
      interviewId: iv.id,
      notes: base?.notes ?? '',
      meetingLink: iv.meetingUrl || base?.meetingLink || '',
      google: base?.google ?? null,
    }),
    [],
  )

  const createInterview = useCallback<InterviewContextValue['createInterview']>(
    async (draft, addToCalendar, linkEventId) => {
      const now = Date.now()
      const iv: Interview = {
        ...draft,
        id: crypto.randomUUID(),
        gamePlan: null,
        storyIds: [],
        storyNotes: {},
        predictedQuestionIds: [],
        practiceSessionIds: [],
        transcriptId: '',
        reviewId: '',
        learningIds: [],
        calendarEventId: '',
        prep: emptyPrep(),
        recording: null,
        createdAt: now,
        updatedAt: now,
        completedAt: 0,
      }
      // Link an existing event rather than creating a duplicate: the one we came from, or a
      // same-day interview/call event for this application that no interview owns yet.
      const owned = new Set(interviews.map((i) => i.calendarEventId).filter(Boolean))
      const link =
        (linkEventId && events.find((e) => e.id === linkEventId)) ||
        (draft.applicationId && draft.date ? events.find((e) => e.jobId === draft.applicationId && e.date === draft.date && (e.type === 'interview' || e.type === 'call') && !owned.has(e.id)) : undefined)
      setInterviews((prev) => [...prev, iv])
      if (link) {
        const { id: _id, createdAt: _c, updatedAt: _u, ...base } = link
        const r = await saveEvent(eventInput(iv, draft.date || link.date, draft.time || link.time, draft.durationMinutes || link.duration, base), link.id, !!link.google && !!settings.account)
        updateInterview(iv.id, { calendarEventId: r.id })
      } else if (addToCalendar && draft.date) {
        const r = await saveEvent(eventInput(iv, draft.date, draft.time, draft.durationMinutes), null, settings.autoSync && !!settings.account)
        updateInterview(iv.id, { calendarEventId: r.id })
      }
      return iv.id
    },
    [interviews, events, saveEvent, eventInput, settings.account, settings.autoSync, setInterviews, updateInterview],
  )

  const setSchedule = useCallback<InterviewContextValue['setSchedule']>(
    async (id, s, inCalendar) => {
      const iv = interviews.find((i) => i.id === id)
      if (!iv) return
      updateInterview(id, { date: s.date, time: s.time, durationMinutes: s.duration })
      const existing = iv.calendarEventId ? events.find((e) => e.id === iv.calendarEventId) : undefined
      if (inCalendar && s.date) {
        const base = existing ? (({ id: _i, createdAt: _c, updatedAt: _u, ...rest }) => rest)(existing) : undefined
        const r = await saveEvent(eventInput(iv, s.date, s.time, s.duration, base), existing?.id ?? null, existing ? !!existing.google && !!settings.account : settings.autoSync && !!settings.account)
        if (r.id !== iv.calendarEventId) updateInterview(id, { calendarEventId: r.id })
      } else if (existing) {
        await deleteEvent(existing.id)
        updateInterview(id, { calendarEventId: '' })
      }
    },
    [interviews, events, saveEvent, deleteEvent, eventInput, settings.account, settings.autoSync, updateInterview],
  )

  const deleteInterview = useCallback<InterviewContextValue['deleteInterview']>(
    async (id, removeEvent) => {
      const iv = interviews.find((i) => i.id === id)
      if (!iv) return
      setInterviews((prev) => prev.filter((i) => i.id !== id))
      // Its transcript and review go with it; Question Bank items, stories, practice and learnings stay.
      setTranscripts((prev) => prev.filter((t) => t.interviewId !== id))
      setReviews((prev) => prev.filter((r) => r.interviewId !== id))
      const url = recordings.current.get(id)
      if (url) URL.revokeObjectURL(url)
      recordings.current.delete(id)
      const e = iv.calendarEventId ? events.find((x) => x.id === iv.calendarEventId) : undefined
      if (e && removeEvent) await deleteEvent(e.id)
      else if (e) {
        const { id: eid, createdAt: _c, updatedAt: _u, ...rest } = e
        await saveEvent({ ...rest, interviewId: '' }, eid, false)
      }
    },
    [interviews, events, deleteEvent, saveEvent, setInterviews, setTranscripts, setReviews],
  )

  const openInterview = useCallback((id: string) => {
    location.hash = `interview/${encodeURIComponent(id)}`
  }, [])

  // Latest list, so several questions added in one click all land (and dedupe against each other).
  const questionsRef = useRef(questions)
  useEffect(() => {
    questionsRef.current = questions
  }, [questions])
  const addQuestion = useCallback<InterviewContextValue['addQuestion']>(
    (x) => {
      const r = upsertQuestion(questionsRef.current, x)
      questionsRef.current = r.list
      setQuestions(r.list)
      return r.id
    },
    [setQuestions],
  )

  const openSession = useCallback((interviewId: string) => practice.sessions.find((s) => s.interviewId === interviewId && !s.endedAt), [practice.sessions])

  const ensureSession = useCallback(
    (interviewId: string) => {
      const open = practice.sessions.find((s) => s.interviewId === interviewId && !s.endedAt)
      if (open) return open.id
      const s = { id: crypto.randomUUID(), interviewId, startedAt: Date.now(), endedAt: 0 }
      setPractice((p) => ({ ...p, sessions: [...p.sessions, s] }))
      if (interviewId) setInterviews((prev) => prev.map((i) => (i.id === interviewId ? { ...i, practiceSessionIds: [...i.practiceSessionIds, s.id] } : i)))
      return s.id
    },
    [practice.sessions, setPractice, setInterviews],
  )

  const finishSession = useCallback((sessionId: string) => setPractice((p) => ({ ...p, sessions: p.sessions.map((s) => (s.id === sessionId ? { ...s, endedAt: Date.now() } : s)) })), [setPractice])

  const addAttempt = useCallback<InterviewContextValue['addAttempt']>(
    (a) => {
      const sessionId = ensureSession(a.interviewId)
      const attempt: PracticeAttempt = { ...a, id: crypto.randomUUID(), sessionId, createdAt: Date.now() }
      // Append only: earlier attempts are never replaced.
      setPractice((p) => ({ ...p, attempts: [...p.attempts, attempt] }))
      setQuestions((prev) => prev.map((q) => (q.id === a.questionId ? { ...q, lastPracticedAt: Date.now() } : q)))
      return attempt
    },
    [ensureSession, setPractice, setQuestions],
  )

  const updateAttempt = useCallback((id: string, patch: Partial<PracticeAttempt>) => setPractice((p) => ({ ...p, attempts: p.attempts.map((a) => (a.id === id ? { ...a, ...patch } : a)) })), [setPractice])

  const recordingUrl = useCallback((interviewId: string) => recordings.current.get(interviewId) ?? '', [])
  const setRecording = useCallback(
    (interviewId: string, file: File | null) => {
      const old = recordings.current.get(interviewId)
      if (old) URL.revokeObjectURL(old)
      recordings.current.delete(interviewId)
      if (file) recordings.current.set(interviewId, URL.createObjectURL(file))
      updateInterview(interviewId, { recording: file ? { name: file.name, type: file.type, size: file.size, addedAt: Date.now() } : null })
      bump((n) => n + 1)
    },
    [updateInterview],
  )

  const deleteTranscript = useCallback<InterviewContextValue['deleteTranscript']>(
    (transcriptId, opts) => {
      const tr = transcripts.find((t) => t.id === transcriptId)
      if (!tr) return
      setTranscripts((prev) => prev.filter((t) => t.id !== transcriptId))
      const iv = interviews.find((i) => i.id === tr.interviewId)
      if (opts.review) setReviews((prev) => prev.filter((r) => r.transcriptId !== transcriptId))
      if (opts.questions && iv) {
        // Only the phrasings recorded from this interview; questions with other sources stay.
        setQuestions((prev) =>
          prev.flatMap((q) => {
            const phrasings = q.phrasings.filter((p) => !(p.real && p.interviewId === iv.id))
            if (phrasings.length === q.phrasings.length) return [q]
            if (!phrasings.length) return []
            return [{ ...q, phrasings, askedCount: Math.max(0, q.askedCount - (q.phrasings.length - phrasings.length)) }]
          }),
        )
      }
      if (iv) updateInterview(iv.id, { transcriptId: '', ...(opts.review ? { reviewId: '' } : {}) })
    },
    [transcripts, interviews, setTranscripts, setReviews, setQuestions, updateInterview],
  )

  const agent = interviewAgents[mode === 'claude' ? 'claude' : 'demo']

  const value = useMemo<InterviewContextValue>(
    () => ({
      interviews,
      stories,
      setStories,
      questions,
      setQuestions,
      practice,
      transcripts,
      setTranscripts,
      reviews,
      setReviews,
      learnings,
      setLearnings,
      playbook,
      setPlaybook,
      coreAnswers,
      setCoreAnswers,
      agent,
      createTarget,
      openCreate: setCreateTarget,
      closeCreate: () => setCreateTarget(null),
      createInterview,
      updateInterview,
      setSchedule,
      deleteInterview,
      openInterview,
      addQuestion,
      ensureSession,
      openSession,
      finishSession,
      addAttempt,
      updateAttempt,
      recordingUrl,
      setRecording,
      deleteTranscript,
    }),
    [
      interviews,
      stories,
      setStories,
      questions,
      setQuestions,
      practice,
      transcripts,
      setTranscripts,
      reviews,
      setReviews,
      learnings,
      setLearnings,
      playbook,
      setPlaybook,
      coreAnswers,
      setCoreAnswers,
      agent,
      createTarget,
      createInterview,
      updateInterview,
      setSchedule,
      deleteInterview,
      openInterview,
      addQuestion,
      ensureSession,
      openSession,
      finishSession,
      addAttempt,
      updateAttempt,
      recordingUrl,
      setRecording,
      deleteTranscript,
    ],
  )
  return <InterviewContext.Provider value={value}>{children}</InterviewContext.Provider>
}
