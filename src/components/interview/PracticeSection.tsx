import { useEffect, useRef, useState } from 'react'
import { useCareer } from '../../career/context'
import { errorText, useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { useInterviews } from '../../interview/context'
import { analyzeAnswer, compareSignals, estimateSeconds, fmtDuration, signalLines } from '../../lib/answerSignals'
import { factLine } from '../../lib/careerFacts'
import { cn } from '../../lib/format'
import { CORE_FAMILY, CORE_KEYS, type CoreKey } from '../../lib/interviewPlaybook'
import { attemptsFor, completedSessions, type PracticeAttempt } from '../../lib/practice'
import type { InterviewQuestion } from '../../lib/questions'
import { storyLine } from '../../lib/stories'
import { PracticeRecorder } from '../recording/PracticeRecorder'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { AutoText, Card, Checks, Chip, Empty, EngineNote, ErrorText, LinkButton } from './ui'
import type { WorkspaceCtx } from './types'
import { VersionEditor } from './VersionEditor'

const QUICK: Array<{ en: string; zh: string }> = [
  { en: 'Tell me about yourself', zh: '请做一下自我介绍' },
  { en: 'Why this role?', zh: '为什么选择这个岗位？' },
]

/** Question → Answer → Review → Improve → Try again. Every attempt is kept. */
export function PracticeSection({ ctx }: { ctx: WorkspaceCtx }) {
  const { t } = useI18n()
  const api = useInterviews()
  const { iv, questions, replyLang } = ctx
  const [selected, setSelected] = useState(ctx.focusQuestionId || questions[0]?.id || '')
  const [newQ, setNewQ] = useState('')
  const q = api.questions.find((x) => x.id === selected)
  const session = api.openSession(iv.id)
  const sessionAttempts = session ? api.practice.attempts.filter((a) => a.sessionId === session.id) : []
  const done = completedSessions(api.practice).filter((s) => s.interviewId === iv.id).length

  const add = (text: string) => {
    if (!text.trim()) return
    const id = api.addQuestion({ text: text.trim(), source: 'manual', company: iv.company, role: iv.role, applicationId: iv.applicationId, interviewId: iv.id, lang: replyLang })
    setSelected(id)
    setNewQ('')
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
        <Icon name="clock" className="size-4 text-ink-3" />
        <span className="min-w-0 flex-1 text-[13px] text-ink-2">
          {session ? t('pr.sessionOpen', { n: sessionAttempts.length }) : t('pr.sessionNone')}
          {done > 0 && <span className="text-ink-3"> · {t('pr.sessionsDone', { n: done })}</span>}
        </span>
        {session ? (
          <Button className="h-8 px-3" disabled={!sessionAttempts.length} onClick={() => api.finishSession(session.id)}>
            {t('pr.finish')}
          </Button>
        ) : (
          <Button className="h-8 px-3" onClick={() => api.ensureSession(iv.id)}>
            {t('pr.start')}
          </Button>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="overflow-hidden rounded-2xl bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
            {questions.length === 0 && <p className="px-4 py-3 text-[13px] text-ink-3">{t('pr.noQuestions')}</p>}
            {questions.map((x) => {
              const n = attemptsFor(api.practice, x.id).length
              return (
                <button
                  key={x.id}
                  type="button"
                  onClick={() => setSelected(x.id)}
                  className={cn('flex w-full min-w-0 items-start gap-2 border-b border-black/[0.05] px-4 py-2.5 text-left last:border-0', selected === x.id ? 'bg-black/[0.045]' : 'hover:bg-black/[0.02]')}
                >
                  <span className="min-w-0 flex-1 text-[13.5px] break-words text-ink">{x.displayQuestion}</span>
                  {n > 0 && <span className="shrink-0 text-[11.5px] text-ink-3 tabular-nums">×{n}</span>}
                </button>
              )
            })}
          </div>
          <div className="flex gap-2">
            <input
              value={newQ}
              onChange={(e) => setNewQ(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && add(newQ)}
              placeholder={t('pr.addPh')}
              className="h-9 min-w-0 flex-1 rounded-xl bg-white px-3 text-[13px] text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.06)] placeholder:text-ink-3/70 focus:outline-none"
            />
            <Button className="h-9 px-3" disabled={!newQ.trim()} onClick={() => add(newQ)}>
              {t('gp.add')}
            </Button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK.map((x) => (
              <Chip key={x.en} onClick={() => add(x[replyLang])}>
                + {x[replyLang]}
              </Chip>
            ))}
          </div>
        </div>

        {q ? <Practice key={q.id} q={q} ctx={ctx} /> : <Empty>{t('pr.pick')}</Empty>}
      </div>
    </div>
  )
}

function Practice({ q, ctx }: { q: InterviewQuestion; ctx: WorkspaceCtx }) {
  const { t, locale } = useI18n()
  const { mode, facts } = useCareer()
  const api = useInterviews()
  const { iv, job, jd, replyLang, keywords } = ctx
  const attempts = attemptsFor(api.practice, q.id)
  const [answer, setAnswer] = useState('')
  const [startedAt, setStartedAt] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  /** A voice answer: its recorded length is the timed duration; text came from transcription or typing. */
  const [recorded, setRecorded] = useState<{ seconds: number; transcribed: boolean } | null>(null)
  const [busy, setBusy] = useState<'' | 'review' | 'optimize' | 'adapt'>('')
  const [error, setError] = useState('')
  const [showId, setShowId] = useState(attempts.at(-1)?.id ?? '')
  const [compare, setCompare] = useState(false)
  const [suggestion, setSuggestion] = useState<{ text: string; reasons: Array<{ dimension: string; note: string }>; engine: 'ai' | 'demo' } | null>(null)
  const timer = useRef<number>(0)
  const engine = mode === 'claude' ? 'ai' : 'demo'

  useEffect(() => {
    if (!startedAt) return
    timer.current = window.setInterval(() => setElapsed(Math.round((Date.now() - startedAt) / 1000)), 500)
    return () => window.clearInterval(timer.current)
  }, [startedAt])

  const coreKey = CORE_KEYS.find((k) => CORE_FAMILY[k] === q.family) as CoreKey | undefined
  const core = coreKey ? api.coreAnswers[coreKey]?.[replyLang] : undefined
  const linkedStories = api.stories.filter((s) => q.linkedStoryIds.includes(s.id) || iv.storyIds.includes(s.id))
  const jobCtx = { title: iv.role, company: iv.company, jd: jd.slice(0, 6000) }

  const review = async () => {
    const duration = recorded ? recorded.seconds : startedAt ? Math.max(1, Math.round((Date.now() - startedAt) / 1000)) : estimateSeconds(answer)
    const timed = !!recorded || !!startedAt
    const sourceType = recorded?.transcribed ? 'transcript' : 'text'
    setStartedAt(0)
    setRecorded(null)
    setBusy('review')
    setError('')
    // The attempt is saved first, so it survives a failed review.
    const a = api.addAttempt({ questionId: q.id, interviewId: iv.id, answerText: answer.trim(), durationSeconds: duration, durationEstimated: !timed, sourceType, feedback: null })
    setShowId(a.id)
    setAnswer('')
    if (iv.status === 'scheduled') ctx.update({ status: 'preparing' })
    try {
      const signals = analyzeAnswer({ question: q.displayQuestion, answer: a.answerText, durationSeconds: timed ? duration : null, keywords })
      const r = await api.agent.reviewPractice({
        language: replyLang,
        question: q.displayQuestion,
        answer: a.answerText,
        durationSeconds: timed ? duration : null,
        signals: signalLines(signals),
        job: job || iv.role ? jobCtx : null,
        playbook: api.playbook.rules,
        stories: linkedStories.map(storyLine),
      })
      const known = api.stories.some((s) => s.id === r.betterStoryId)
      // Issues come from the measured signals plus the review — both describe this answer only.
      const issues = [...new Set([...signals.issues, ...r.issues])]
      api.updateAttempt(a.id, {
        feedback: {
          ...r,
          betterStoryId: known ? r.betterStoryId : '',
          issues,
          directRatio: signals.direct?.ratio ?? null,
          directSeconds: signals.direct?.seconds ?? null,
          engine,
          createdAt: Date.now(),
        },
      })
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setBusy('')
    }
  }

  const improve = async (text: string, kind: 'answer' | 'core_answer') => {
    setBusy(kind === 'answer' ? 'optimize' : 'adapt')
    setError('')
    try {
      const r = await api.agent.optimizeAnswer({ language: replyLang, kind, question: q.displayQuestion, text, facts: ctx.relevantFacts.map(factLine), playbook: api.playbook.rules, job: jobCtx })
      setSuggestion({ text: r.text, reasons: r.reasons, engine })
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setBusy('')
    }
  }

  const shown = attempts.find((a) => a.id === showId)
  const prev = shown ? attempts[attempts.indexOf(shown) - 1] : undefined
  const betterStory = shown?.feedback?.betterStoryId ? api.stories.find((s) => s.id === shown.feedback!.betterStoryId) : undefined
  const setAnswerState = (patch: Partial<InterviewQuestion>) => api.setQuestions((list) => list.map((x) => (x.id === q.id ? { ...x, ...patch, updatedAt: Date.now() } : x)))

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="min-w-0">
        <p className="text-[18px] leading-snug font-semibold break-words text-ink">{q.displayQuestion}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <Chip>{t(`qc.${q.category}` as MessageKey)}</Chip>
          {linkedStories.slice(0, 3).map((s) => (
            <Chip key={s.id} onClick={() => ctx.openStory(s.id, { tab: 'answers' })}>
              {s.title}
            </Chip>
          ))}
        </div>
      </div>

      {coreKey && (
        <Card title={t('pr.coreAnswer', { name: t(`ca.${coreKey}` as MessageKey) })} footer={t('pr.coreHint')}>
          {core?.text.trim() ? <p className="text-[13.5px] leading-relaxed break-words whitespace-pre-wrap text-ink-2">{core.text}</p> : <p className="text-[13px] text-ink-3">{t('pr.noCore')}</p>}
          {core?.text.trim() && (
            <LinkButton className="mt-2" disabled={busy === 'adapt'} onClick={() => void improve(core.text, 'core_answer')}>
              {t('pr.adapt', { role: iv.role || t('pr.thisRole') })}
            </LinkButton>
          )}
        </Card>
      )}

      <div className="rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-[12px] font-medium tracking-wide text-ink-3 uppercase">{attempts.length ? t('pr.attemptN', { n: attempts.length + 1 }) : t('pr.yourAnswer')}</p>
          {startedAt ? (
            <button type="button" onClick={() => setStartedAt(0)} className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ink tabular-nums">
              <span className="size-1.5 rounded-full bg-ink" />
              {fmtDuration(elapsed)} · {t('pr.stop')}
            </button>
          ) : (
            <LinkButton
              onClick={() => {
                setElapsed(0)
                setStartedAt(Date.now())
              }}
            >
              {t('pr.timer')}
            </LinkButton>
          )}
        </div>
        <PracticeRecorder
          interviewId={iv.id}
          questionId={q.id}
          onAnswer={(x) => {
            setStartedAt(0)
            setRecorded({ seconds: x.seconds, transcribed: x.text != null })
            if (x.text != null) setAnswer(x.text)
          }}
        />
        <AutoText value={answer} onChange={setAnswer} placeholder={t('pr.answerPh')} minRows={5} className="mt-2" />
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <Button variant="primary" loading={busy === 'review'} disabled={!answer.trim() || !!busy} onClick={() => void review()}>
            {t('pr.saveReview')}
          </Button>
          <span className="text-[12px] text-ink-3">{recorded ? t('rec.practiceTimed', { d: fmtDuration(recorded.seconds) }) : startedAt ? t('pr.timed') : answer.trim() ? t('pr.estimated', { d: fmtDuration(estimateSeconds(answer)) }) : t('pr.textOnly')}</span>
        </div>
        <ErrorText>{error}</ErrorText>
      </div>

      {shown && (
        <Card
          title={t('pr.attemptTitle', { n: attempts.indexOf(shown) + 1, d: fmtDuration(shown.durationSeconds) })}
          action={
            <span className="text-[12px] text-ink-3">
              {new Date(shown.createdAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}
              {shown.durationEstimated && ` · ${t('pr.est')}`}
            </span>
          }
        >
          <p className="text-[13.5px] leading-relaxed break-words whitespace-pre-wrap text-ink-2">{shown.answerText}</p>
          {shown.feedback ? (
            <div className="mt-3 flex flex-col gap-3 border-t border-black/[0.05] pt-3">
              <p className="flex flex-wrap items-center gap-2 text-[13.5px] text-ink">
                {shown.feedback.summary}
                <EngineNote engine={shown.feedback.engine} />
              </p>
              <Checks checks={shown.feedback.checks} />
              {shown.feedback.ownershipQuestion && (
                <p className="rounded-xl bg-[#f5f5f7] px-3 py-2 text-[13px] text-ink">
                  <span className="text-ink-3">{t('pr.askYourself')}: </span>
                  {shown.feedback.ownershipQuestion}
                </p>
              )}
              {shown.feedback.strongerStructure && (
                <div>
                  <p className="text-[12px] font-medium text-ink-3">{t('pr.structure')}</p>
                  <p className="text-[13.5px] break-words text-ink">{shown.feedback.strongerStructure}</p>
                </div>
              )}
              {betterStory && (
                <p className="text-[13px] text-ink-2">
                  {t('pr.betterStory')}: <LinkButton onClick={() => ctx.openStory(betterStory.id)}>{betterStory.title}</LinkButton>
                  {shown.feedback.betterStoryWhy && ` — ${shown.feedback.betterStoryWhy}`}
                </p>
              )}
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                <LinkButton disabled={busy === 'optimize'} onClick={() => void improve(shown.answerText, 'answer')}>
                  {t('pr.improve')}
                </LinkButton>
                <LinkButton onClick={() => setAnswer(shown.answerText)}>{t('pr.tryAgain')}</LinkButton>
                <LinkButton onClick={() => setAnswer('')}>{t('pr.tryFresh')}</LinkButton>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-[12.5px] text-ink-3">{busy === 'review' ? t('pr.reviewing') : t('pr.noFeedback')}</p>
          )}
        </Card>
      )}

      {suggestion && (
        <Card title={t('pr.suggested')}>
          <VersionEditor
            text={q.currentAnswer}
            state={q.answerState === 'none' ? 'draft' : q.answerState}
            suggestion={suggestion}
            onText={(text) => setAnswerState({ currentAnswer: text, answerState: q.answerState === 'none' ? 'draft' : q.answerState })}
            onState={(s) => setAnswerState({ answerState: s === 'needs_review' ? 'draft' : s })}
            onAccept={(text) => {
              // Saved as this question's answer — the Core Answer itself is never overwritten.
              setAnswerState({ currentAnswer: text, answerState: q.answerState === 'locked' ? 'locked' : 'draft' })
              setSuggestion(null)
            }}
            onReject={() => setSuggestion(null)}
          />
        </Card>
      )}

      {attempts.length > 0 && (
        <Card
          title={t('pr.history')}
          action={
            attempts.length > 1 && (
              <LinkButton onClick={() => setCompare((c) => !c)}>{compare ? t('pr.hideCompare') : t('pr.compare')}</LinkButton>
            )
          }
        >
          <div className="flex flex-col divide-y divide-black/[0.05]">
            {attempts.map((a, i) => (
              <button key={a.id} type="button" onClick={() => setShowId(a.id)} className={cn('flex min-w-0 items-center gap-3 py-2 text-left', a.id === showId && 'font-medium')}>
                <span className="w-24 shrink-0 text-[13px] text-ink">{t('pr.attemptShort', { n: i + 1 })}</span>
                <span className="text-[13px] text-ink-2 tabular-nums">
                  {fmtDuration(a.durationSeconds)}
                  {a.durationEstimated && <span className="text-ink-3"> ({t('pr.est')})</span>}
                </span>
                <span className="min-w-0 flex-1 truncate text-right text-[12px] text-ink-3">{a.feedback ? t('pr.issuesN', { n: a.feedback.issues.length }) : '—'}</span>
              </button>
            ))}
          </div>
          {compare && shown && <Compare a={prev ?? attempts.at(-2)!} b={prev ? shown : attempts.at(-1)!} q={q} keywords={keywords} />}
        </Card>
      )}
      {facts.length === 0 && <p className="text-[12px] text-ink-3">{t('pr.noFactsHint')}</p>}
    </div>
  )
}

/** Only differences the stored text actually supports. */
function Compare({ a, b, q, keywords }: { a: PracticeAttempt; b: PracticeAttempt; q: InterviewQuestion; keywords: string[] }) {
  const { t } = useI18n()
  const api = useInterviews()
  const all = attemptsFor(api.practice, q.id)
  const sa = analyzeAnswer({ question: q.displayQuestion, answer: a.answerText, durationSeconds: a.durationEstimated ? null : a.durationSeconds, keywords })
  const sb = analyzeAnswer({ question: q.displayQuestion, answer: b.answerText, durationSeconds: b.durationEstimated ? null : b.durationSeconds, keywords })
  const diff = compareSignals(sa, sb)
  return (
    <div className="mt-3 rounded-xl bg-[#f5f5f7] p-3">
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-[13px] text-ink">
        <span>
          {t('pr.attemptShort', { n: all.indexOf(a) + 1 })} · {fmtDuration(a.durationSeconds)}
        </span>
        <span>→</span>
        <span>
          {t('pr.attemptShort', { n: all.indexOf(b) + 1 })} · {fmtDuration(b.durationSeconds)}
        </span>
      </div>
      {(a.durationEstimated || b.durationEstimated) && <p className="mt-1 text-[11.5px] text-ink-3">{t('pr.compareEstimated')}</p>}
      <p className="mt-2 text-[12px] font-medium text-ink-3">{t('pr.observed')}</p>
      {diff.improved.length + diff.regressed.length === 0 ? (
        <p className="text-[13px] text-ink-2">{t('pr.noDiff')}</p>
      ) : (
        <ul className="mt-0.5 flex flex-col gap-0.5 text-[13px] text-ink">
          {diff.improved.map((k) => (
            <li key={k}>– {t(`cmp.${k}` as MessageKey)}</li>
          ))}
          {diff.regressed.map((k) => (
            <li key={k} className="text-ink-2">
              – {t(`cmp.${k}` as MessageKey)}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
