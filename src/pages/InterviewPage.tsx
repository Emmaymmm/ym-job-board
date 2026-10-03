import { useState } from 'react'
import { useCalendar } from '../calendar/context'
import { useCareer } from '../career/context'
import { GamePlanSection } from '../components/interview/GamePlanSection'
import { InterviewSheet } from '../components/interview/InterviewSheet'
import { OverviewSection } from '../components/interview/OverviewSection'
import { PracticeSection } from '../components/interview/PracticeSection'
import { QuestionBank } from '../components/interview/QuestionBank'
import { ReviewSection } from '../components/interview/ReviewSection'
import { StoriesSection } from '../components/interview/StoriesSection'
import { StorySheet } from '../components/interview/StorySheet'
import { TranscriptSection } from '../components/interview/TranscriptSection'
import { whenText } from '../components/interview/format'
import { RecordingStatusLine } from '../components/recording/RecordingCard'
import { SECTIONS, type WorkspaceCtx, type WorkspaceSection } from '../components/interview/types'
import { AiModeBadge } from '../components/ui/AiModeBadge'
import { Button } from '../components/ui/Button'
import { Icon } from '../components/ui/Icon'
import { Segmented } from '../components/ui/Segmented'
import { useI18n } from '../i18n/context'
import type { MessageKey } from '../i18n/en'
import { useInterviews } from '../interview/context'
import { roleKeywords } from '../lib/answerSignals'
import { relevantFacts } from '../lib/careerFacts'
import { isPast, scheduleOf } from '../lib/interviews'
import type { Opportunity } from '../lib/opportunities'
import type { Story } from '../lib/stories'
import type { Job } from '../types/job'

interface InterviewPageProps {
  interviewId: string
  jobs: Job[]
  opportunities: Opportunity[]
  onBack: () => void
  onOpenApplication: (jobId: string) => void
}

/** Interview Workspace: before and after one real interview. Sections stay inside the workspace. */
export function InterviewPage({ interviewId, jobs, opportunities, onBack, onOpenApplication }: InterviewPageProps) {
  const { t, lang, locale } = useI18n()
  const { events } = useCalendar()
  const { facts, library } = useCareer()
  const api = useInterviews()
  const [section, setSection] = useState<WorkspaceSection>(() => {
    const s = new URLSearchParams(location.hash.split('?')[1] ?? '').get('s')
    return (SECTIONS as readonly string[]).includes(s ?? '') ? (s as WorkspaceSection) : 'overview'
  })
  const [focusQuestionId, setFocusQuestionId] = useState(() => new URLSearchParams(location.hash.split('?')[1] ?? '').get('q') ?? '')
  const [editing, setEditing] = useState(false)
  const [story, setStory] = useState<{ id: string | null; tab?: 'details' | 'deepdive' | 'answers'; initial?: Partial<Story> } | null>(null)
  const iv = api.interviews.find((i) => i.id === interviewId)

  const job = iv ? jobs.find((j) => j.id === iv.applicationId) : undefined
  const opp = iv ? opportunities.find((o) => o.id === (iv.opportunityId || job?.opportunityId)) : undefined
  const jd = opp?.jd || job?.jd || ''
  // Cheap to compute; the React Compiler memoizes the component, so no manual useMemo.
  const keywords = roleKeywords(iv?.role ?? '', job?.studio?.jdAnalysis?.keywords.slice(0, 8) ?? [])
  const relevant = relevantFacts(facts, `${iv?.role ?? ''} ${jd}`, 25)

  if (!iv) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 pt-12 text-center sm:px-8">
        <p className="text-[14px] text-ink-2">{t('iv.notFound')}</p>
        <Button className="mt-4" onClick={onBack}>
          {t('iv.back')}
        </Button>
      </div>
    )
  }

  const schedule = scheduleOf(iv, events)
  const ctx: WorkspaceCtx = {
    iv,
    job,
    opp,
    jd,
    resume: library.resumes.find((r) => r.id === iv.resumeId),
    schedule,
    past: isPast(schedule),
    replyLang: iv.language === 'mixed' ? lang : iv.language,
    brief: { company: iv.company, role: iv.role, round: iv.round, type: iv.interviewType, interviewLanguage: iv.language },
    keywords,
    relevantFacts: relevant,
    selectedStories: iv.storyIds.flatMap((id) => api.stories.filter((s) => s.id === id)),
    questions: api.questions.filter((q) => q.interviewId === iv.id || iv.predictedQuestionIds.includes(q.id) || q.phrasings.some((p) => p.interviewId === iv.id)),
    update: (patch) => api.updateInterview(iv.id, patch),
    goto: (s, questionId) => {
      setSection(s)
      if (questionId) setFocusQuestionId(questionId)
      window.scrollTo({ top: 0 })
    },
    focusQuestionId,
    openStory: (id, opts) => setStory({ id, ...opts }),
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-6 pb-24 sm:px-8">
      <button type="button" onClick={onBack} className="flex items-center gap-1 text-[13px] font-medium text-ink-2 hover:text-ink">
        <Icon name="chevronLeft" className="size-4" />
        {t('iv.back')}
      </button>

      <div className="mt-4 flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-3 text-[13px] font-medium text-ink-3">
            {t('iv.workspace')}
            <AiModeBadge />
          </p>
          <h2 className="mt-0.5 text-[28px] leading-tight font-bold tracking-[-0.03em] break-words text-ink sm:text-[32px]">{iv.company || t('iv.untitled')}</h2>
          <p className="mt-1 text-[15px] break-words text-ink-2">{iv.role}</p>
          <p className="mt-1.5 text-[12.5px] text-ink-3">
            {[iv.round, t(`ivt.${iv.interviewType}` as MessageKey), whenText(schedule, t, locale), t(`ivst.${iv.status}` as MessageKey)].filter(Boolean).join('  ·  ')}
          </p>
          <p className="mt-1 text-[12.5px] text-ink-2 empty:hidden">
            <RecordingStatusLine interviewId={iv.id} />
          </p>
        </div>
        <Button icon="more" onClick={() => setEditing(true)}>
          {t('iv.editDetails')}
        </Button>
      </div>

      <div className="mt-5 -mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        <Segmented<WorkspaceSection> label={t('iv.sections')} value={section} onChange={(s) => ctx.goto(s)} options={SECTIONS.map((s) => ({ value: s, label: t(`ivs.${s}` as MessageKey) }))} />
      </div>

      <div className="mt-5">
        {section === 'overview' && <OverviewSection ctx={ctx} onOpenApplication={onOpenApplication} />}
        {section === 'plan' && <GamePlanSection ctx={ctx} />}
        {section === 'stories' && <StoriesSection ctx={ctx} />}
        {section === 'practice' && <PracticeSection key={focusQuestionId} ctx={ctx} />}
        {section === 'transcript' && <TranscriptSection ctx={ctx} />}
        {section === 'review' && <ReviewSection ctx={ctx} />}
        {section === 'questions' && <QuestionBank scope={ctx} />}
      </div>

      {editing && <InterviewSheet jobs={jobs} interviewId={iv.id} onClose={() => setEditing(false)} />}
      {story && (
        <StorySheet
          key={story.id ?? 'new'}
          storyId={story.id}
          initial={story.initial}
          initialTab={story.tab}
          onClose={() => setStory(null)}
          onCreated={(id) => {
            // A story created from this workspace is selected for it.
            if (!iv.storyIds.includes(id)) api.updateInterview(iv.id, { storyIds: [...iv.storyIds, id] })
          }}
          onPractice={(s) => {
            setStory(null)
            const qid = api.addQuestion({ text: lang === 'zh' ? `讲讲「${s.title}」这段经历` : `Walk me through ${s.title}`, source: 'manual', company: iv.company, role: iv.role, applicationId: iv.applicationId, interviewId: iv.id, storyIds: [s.id], lang })
            ctx.goto('practice', qid)
          }}
        />
      )}
    </div>
  )
}
