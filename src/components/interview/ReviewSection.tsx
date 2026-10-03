import { useState } from 'react'
import { useCareer } from '../../career/context'
import { errorText, useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { useInterviews } from '../../interview/context'
import { analyzeAnswer, fmtDuration, signalLines } from '../../lib/answerSignals'
import { factLine } from '../../lib/careerFacts'
import { emptyReview, type InterviewReview, type QuestionReview } from '../../lib/interviewReview'
import { familyOf } from '../../lib/questions'
import type { IssueKey } from '../../lib/schemas'
import { storyLine } from '../../lib/stories'
import { buildExchanges } from '../../lib/transcripts'
import { Button, Spinner } from '../ui/Button'
import { AutoText, Bullets, Card, Checks, Empty, EngineNote, ErrorText, LinkButton } from './ui'
import type { WorkspaceCtx } from './types'
import { VersionEditor } from './VersionEditor'

/** Interview review from the corrected transcript. Behaviour, not personality; no single score. */
export function ReviewSection({ ctx }: { ctx: WorkspaceCtx }) {
  const { t, locale } = useI18n()
  const { mode } = useCareer()
  const api = useInterviews()
  const { iv, jd, replyLang, brief, keywords, selectedStories } = ctx
  const tr = api.transcripts.find((x) => x.id === iv.transcriptId)
  const review = api.reviews.find((r) => r.id === iv.reviewId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const stale = !!(review && tr && review.engine !== 'manual' && tr.updatedAt > review.transcriptUpdatedAt)
  const storyPool = [...selectedStories, ...api.stories.filter((s) => !iv.storyIds.includes(s.id))].slice(0, 20)

  const save = (r: InterviewReview) => {
    api.setReviews((prev) => (prev.some((x) => x.id === r.id) ? prev.map((x) => (x.id === r.id ? r : x)) : [...prev, r]))
    if (iv.reviewId !== r.id) ctx.update({ reviewId: r.id })
  }

  const generate = async () => {
    if (!tr) return
    setBusy(true)
    setError('')
    try {
      // Always the corrected segments — never the raw text.
      const exchanges = buildExchanges(tr.segments).filter((e) => e.answer.trim())
      const signals = exchanges.map((e) => analyzeAnswer({ question: e.question, answer: e.answer, durationSeconds: e.durationSeconds, keywords, pieces: e.pieces }))
      const observations: string[] = []
      // A microphone-only capture may hold just the candidate's side: say so rather than let silence read as content.
      if (tr.captureSource === 'microphone')
        observations.push(replyLang === 'zh' ? '录音来源：仅麦克风。转写可能只包含候选人一方，面试官的问题可能缺失或不完整。' : 'Capture source: microphone only. The transcript may contain only the candidate; interviewer questions may be missing or incomplete.')
      exchanges.forEach((e, i) => {
        let follow = 0
        for (let j = i + 1; j < exchanges.length && exchanges[j].followUp; j++) follow++
        const q = `“${e.question.slice(0, 80)}”`
        // Observable structure only, in the review language.
        const zh = replyLang === 'zh'
        if (!e.followUp && follow) observations.push(`${q} — ${zh ? `面试官在此之后追问了 ${follow} 次` : `the interviewer asked ${follow} follow-up question(s) after this`}`)
        if (e.interjections) observations.push(`${q} — ${zh ? `回答过程中面试官插话 ${e.interjections} 次` : `the interviewer spoke ${e.interjections} time(s) during the answer`}`)
      })
      const r = await api.agent.reviewInterview({
        language: replyLang,
        interview: brief,
        jd,
        playbook: api.playbook.rules,
        stories: storyPool.map(storyLine),
        exchanges: exchanges.map((e, i) => ({ index: e.index, question: e.question, answer: e.answer, durationSeconds: e.durationSeconds, signals: signalLines(signals[i]) })),
        observations,
      })
      const known = new Set(api.stories.map((s) => s.id))
      const questions: QuestionReview[] = exchanges.map((e, i) => {
        const ai = r.questions.find((q) => q.index === e.index)
        // Re-measure with the sentence Claude identified, so the timing stays a measurement.
        const s = ai?.directAnswerQuote ? analyzeAnswer({ question: e.question, answer: e.answer, durationSeconds: e.durationSeconds, keywords, pieces: e.pieces, directQuote: ai.directAnswerQuote }) : signals[i]
        const old = review?.questions.find((x) => x.question === e.question)
        const bank = api.questions.find((q) => q.family === familyOf(e.question, iv.company).key)
        return {
          index: e.index,
          question: e.question,
          questionId: bank?.id ?? '',
          answer: e.answer,
          durationSeconds: e.durationSeconds,
          durationLabel: e.durationSeconds != null ? s.durationLabel : '',
          directSeconds: s.direct?.seconds ?? null,
          directRatio: s.direct?.ratio ?? null,
          fillers: s.fillers,
          fillerFlag: s.fillerFlag,
          repeated: s.repeated,
          interjections: e.interjections,
          whatWorked: ai?.whatWorked ?? [],
          couldImprove: ai?.couldImprove ?? [],
          checks: ai?.checks ?? [],
          suggestedStructure: ai?.suggestedStructure ?? '',
          relevantStoryId: ai && known.has(ai.relevantStoryId) ? ai.relevantStoryId : '',
          ownershipQuestion: ai?.ownershipQuestion ?? '',
          issues: [...new Set<IssueKey>([...s.issues, ...(ai?.issues ?? [])])],
          improvedDraft: old?.improvedDraft ?? null,
        }
      })
      const base = review ?? emptyReview(iv.id, tr.id)
      save({
        ...base,
        transcriptId: tr.id,
        engine: mode === 'claude' ? 'ai' : 'demo',
        summary: r.summary,
        strongMoments: r.strongMoments,
        areasToImprove: r.areasToImprove,
        topics: r.topics,
        missedOpportunities: r.missedOpportunities,
        nextPractice: r.nextPractice,
        questions,
        transcriptUpdatedAt: tr.updatedAt,
        updatedAt: Date.now(),
      })
      ctx.update({ status: 'reviewed', completedAt: iv.completedAt || Date.now() })
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setBusy(false)
    }
  }

  const setNotes = (userNotes: string) => save({ ...(review ?? emptyReview(iv.id, tr?.id ?? '')), userNotes, updatedAt: Date.now() })
  const patchQ = (index: number, p: Partial<QuestionReview>) => review && save({ ...review, questions: review.questions.map((q) => (q.index === index ? { ...q, ...p } : q)), updatedAt: Date.now() })

  const issueCounts = new Map<IssueKey, number>()
  for (const q of review?.questions ?? []) for (const i of q.issues) issueCounts.set(i, (issueCounts.get(i) ?? 0) + 1)
  const noFillersAnywhere = !!review?.questions.length && review.questions.every((q) => !q.fillers.length)

  return (
    <div className="flex flex-col gap-5">
      {tr ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" icon="sparkles" loading={busy} onClick={() => void generate()}>
            {review && review.engine !== 'manual' ? t('rv.again') : t('rv.generate')}
          </Button>
          {stale && <span className="text-[12.5px] text-ink">{t('rv.stale')}</span>}
          {review && review.engine !== 'manual' && (
            <span className="text-[12px] text-ink-3">
              {new Date(review.updatedAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })} · <EngineNote engine={review.engine} />
            </span>
          )}
        </div>
      ) : (
        <Empty>
          {t('rv.needTranscript')} <LinkButton onClick={() => ctx.goto('transcript')}>{t('rv.addTranscript')}</LinkButton>
        </Empty>
      )}
      {busy && (
        <p className="flex items-center gap-2 text-[13px] text-ink-2">
          <Spinner className="text-ink-3" />
          {t('rv.working')}
        </p>
      )}
      <ErrorText>{error}</ErrorText>

      {review && review.engine !== 'manual' && (
        <>
          <Card title={t('rv.summary')}>
            <p className="text-[14px] leading-relaxed break-words text-ink">{review.summary}</p>
          </Card>
          <div className="grid gap-4 md:grid-cols-2">
            <Card title={t('rv.strong')}>{review.strongMoments.length ? <Bullets items={review.strongMoments} /> : <p className="text-[13px] text-ink-3">—</p>}</Card>
            <Card title={t('rv.improve')}>{review.areasToImprove.length ? <Bullets items={review.areasToImprove} /> : <p className="text-[13px] text-ink-3">—</p>}</Card>
            <Card title={t('rv.asked', { n: review.questions.length })}>
              <ol className="flex flex-col gap-1 text-[13.5px] text-ink">
                {review.questions.map((q) => (
                  <li key={q.index} className="flex gap-2">
                    <span className="w-4 shrink-0 text-ink-3 tabular-nums">{q.index}</span>
                    <span className="min-w-0 break-words">{q.question}</span>
                  </li>
                ))}
              </ol>
            </Card>
            <Card title={t('rv.topics')} footer={t('rv.topicsHint')}>
              {review.topics.length ? <Bullets items={review.topics.map((x) => (x.observation.startsWith(x.topic) ? x.observation : `${x.topic} — ${x.observation}`))} /> : <p className="text-[13px] text-ink-3">{t('rv.noTopics')}</p>}
            </Card>
            <Card title={t('rv.missed')}>{review.missedOpportunities.length ? <Bullets items={review.missedOpportunities} /> : <p className="text-[13px] text-ink-3">—</p>}</Card>
            <Card title={t('rv.next')}>{review.nextPractice.length ? <Bullets items={review.nextPractice} /> : <p className="text-[13px] text-ink-3">—</p>}</Card>
          </div>

          {issueCounts.size > 0 && (
            <Card title={t('rv.session')} footer={t('rv.sessionHint')}>
              <Bullets items={[...issueCounts.entries()].map(([k, n]) => t('rv.sessionItem', { issue: t(`issue.${k}` as MessageKey), n }))} />
            </Card>
          )}
          {noFillersAnywhere && <p className="text-[12px] text-ink-3">{t('rv.cleaned')}</p>}

          <h3 className="mt-2 text-[17px] font-semibold tracking-[-0.01em] text-ink">{t('rv.byQuestion')}</h3>
          {review.questions.map((q) => (
            <QuestionCard key={q.index} q={q} ctx={ctx} onPatch={(p) => patchQ(q.index, p)} />
          ))}
        </>
      )}

      <Card title={t('rv.notes')} footer={t('rv.notesHint')}>
        <AutoText value={review?.userNotes ?? ''} onChange={setNotes} placeholder={t('rv.notesPh')} minRows={4} />
      </Card>

      {review && (
        <div>
          {confirmDelete ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[13px] text-ink-2">{t('rv.deleteHint')}</span>
              <Button
                variant="danger"
                onClick={() => {
                  api.setReviews((prev) => prev.filter((r) => r.id !== review.id))
                  ctx.update({ reviewId: '', status: iv.status === 'reviewed' ? 'completed' : iv.status })
                  setConfirmDelete(false)
                }}
              >
                {t('rv.deleteConfirm')}
              </Button>
              <Button onClick={() => setConfirmDelete(false)}>{t('modal.cancel')}</Button>
            </div>
          ) : (
            <LinkButton className="text-[#d70015]" onClick={() => setConfirmDelete(true)}>
              {t('rv.delete')}
            </LinkButton>
          )}
        </div>
      )}
    </div>
  )
}

function QuestionCard({ q, ctx, onPatch }: { q: QuestionReview; ctx: WorkspaceCtx; onPatch: (p: Partial<QuestionReview>) => void }) {
  const { t } = useI18n()
  const { mode } = useCareer()
  const api = useInterviews()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const story = q.relevantStoryId ? api.stories.find((s) => s.id === q.relevantStoryId) : undefined
  const kindRange = q.durationSeconds != null ? analyzeAnswer({ question: q.question, answer: q.answer, durationSeconds: q.durationSeconds }).expected : null

  const draft = async () => {
    setBusy(true)
    setError('')
    try {
      const r = await api.agent.improveAnswer({
        language: ctx.replyLang,
        question: q.question,
        answer: q.answer,
        facts: ctx.relevantFacts.map(factLine),
        stories: ctx.selectedStories.map(storyLine),
        jd: ctx.jd.slice(0, 6000),
        playbook: api.playbook.rules,
      })
      // Starts as a draft; the user edits, confirms or locks it.
      onPatch({ improvedDraft: { text: r.improvedDraft, state: 'draft', notes: r.notes, placeholders: r.placeholders, engine: mode === 'claude' ? 'ai' : 'demo' } })
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setBusy(false)
    }
  }

  const tryAgain = () => {
    const id = q.questionId && api.questions.some((x) => x.id === q.questionId) ? q.questionId : api.addQuestion({ text: q.question, source: 'real_interview', company: ctx.iv.company, role: ctx.iv.role, applicationId: ctx.iv.applicationId, interviewId: ctx.iv.id, lang: ctx.replyLang })
    if (id !== q.questionId) onPatch({ questionId: id })
    ctx.goto('practice', id)
  }

  const saveToBank = () => {
    const d = q.improvedDraft
    if (!d) return
    const id = q.questionId && api.questions.some((x) => x.id === q.questionId) ? q.questionId : api.addQuestion({ text: q.question, source: 'real_interview', company: ctx.iv.company, role: ctx.iv.role, applicationId: ctx.iv.applicationId, interviewId: ctx.iv.id, lang: ctx.replyLang })
    api.setQuestions((list) => list.map((x) => (x.id === id && x.answerState !== 'locked' ? { ...x, currentAnswer: d.text, answerState: d.state, updatedAt: Date.now() } : x)))
    if (id !== q.questionId) onPatch({ questionId: id })
  }

  return (
    <div className="min-w-0 rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
      <p className="text-[12px] text-ink-3 tabular-nums">#{q.index}</p>
      <p className="text-[15px] font-semibold break-words text-ink">{q.question}</p>

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-ink-2">
        <span>
          {t('rv.duration')}: {q.durationSeconds != null ? `${fmtDuration(q.durationSeconds)} · ${t(`dur.${q.durationLabel || 'appropriate'}` as MessageKey)}` : t('rv.noTimestamps')}
        </span>
        {q.interjections > 0 && <span>{t('rv.interjections', { n: q.interjections })}</span>}
      </div>
      {kindRange && q.durationLabel && q.durationLabel !== 'appropriate' && <p className="mt-0.5 text-[12px] text-ink-3">{t('rv.durationHint', { min: kindRange[0], max: kindRange[1] })}</p>}
      {q.issues.includes('late_direct_answer') && (
        <p className="mt-2 rounded-xl bg-[#f5f5f7] px-3 py-2 text-[13px] text-ink">
          {q.directSeconds != null ? t('rv.lateAt', { t: fmtDuration(q.directSeconds) }) : t('rv.lateRatio', { p: Math.round((q.directRatio ?? 0) * 100) })}
        </p>
      )}
      {q.fillerFlag && <p className="mt-2 text-[12.5px] text-ink-2">{t('rv.fillers', { list: q.fillers.map((f) => `${f.word} ×${f.count}`).join(', ') })}</p>}
      {q.repeated.map((r) => (
        <p key={r.phrase} className="mt-2 text-[12.5px] text-ink-2">
          {t('rv.repeated', { phrase: r.phrase, n: r.count })}
        </p>
      ))}

      <button type="button" onClick={() => setOpen((o) => !o)} className="mt-3 text-[12.5px] font-medium text-ink-2 hover:text-ink">
        {open ? t('rv.hideAnswer') : t('rv.showAnswer')}
      </button>
      {open && <p className="mt-1.5 max-w-[80ch] rounded-xl bg-[#f5f5f7] px-3 py-2 text-[13px] leading-relaxed break-words whitespace-pre-wrap text-ink-2">{q.answer}</p>}

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <p className="text-[12px] font-medium text-ink-3">{t('rv.worked')}</p>
          {q.whatWorked.length ? <Bullets items={q.whatWorked} className="mt-1 text-[13px]" /> : <p className="text-[13px] text-ink-3">—</p>}
        </div>
        <div>
          <p className="text-[12px] font-medium text-ink-3">{t('rv.couldImprove')}</p>
          {q.couldImprove.length ? <Bullets items={q.couldImprove} className="mt-1 text-[13px]" /> : <p className="text-[13px] text-ink-3">—</p>}
        </div>
      </div>
      <div className="mt-3">
        <Checks checks={q.checks} />
      </div>
      {q.ownershipQuestion && (
        <p className="mt-2 rounded-xl bg-[#f5f5f7] px-3 py-2 text-[13px] text-ink">
          <span className="text-ink-3">{t('pr.askYourself')}: </span>
          {q.ownershipQuestion}
        </p>
      )}
      {q.suggestedStructure && (
        <div className="mt-3">
          <p className="text-[12px] font-medium text-ink-3">{t('pr.structure')}</p>
          <p className="text-[13.5px] break-words text-ink">{q.suggestedStructure}</p>
        </div>
      )}
      {story && (
        <p className="mt-2 text-[13px] text-ink-2">
          {t('rv.story')}: <LinkButton onClick={() => ctx.openStory(story.id)}>{story.title}</LinkButton>
        </p>
      )}

      <div className="mt-4 border-t border-black/[0.05] pt-3">
        {q.improvedDraft ? (
          <>
            <p className="mb-1.5 flex flex-wrap items-center gap-2 text-[12px] font-medium text-ink-3">
              {t('rv.improved')} <EngineNote engine={q.improvedDraft.engine} />
            </p>
            <VersionEditor
              text={q.improvedDraft.text}
              state={q.improvedDraft.state}
              suggestion={null}
              onText={(text) => onPatch({ improvedDraft: { ...q.improvedDraft!, text } })}
              onState={(state) => onPatch({ improvedDraft: { ...q.improvedDraft!, state: state === 'needs_review' ? 'draft' : state } })}
              onAccept={() => {}}
              onReject={() => {}}
            />
            {q.improvedDraft.placeholders.length > 0 && <p className="mt-1.5 text-[12px] text-ink-3">{t('rv.placeholders', { list: q.improvedDraft.placeholders.join(' ') })}</p>}
            {q.improvedDraft.notes.map((n, i) => (
              <p key={i} className="mt-1 text-[12px] text-ink-3">
                {n}
              </p>
            ))}
            <LinkButton className="mt-2" onClick={saveToBank}>
              {t('rv.saveToBank')}
            </LinkButton>
          </>
        ) : (
          <LinkButton disabled={busy} onClick={() => void draft()}>
            {busy ? <Spinner className="size-3.5" /> : t('rv.draft')}
          </LinkButton>
        )}
        <ErrorText>{error}</ErrorText>
      </div>
      <div className="mt-3 flex flex-wrap gap-3">
        <Button className="h-8 px-3" icon="chat" onClick={tryAgain}>
          {t('pr.tryAgain')}
        </Button>
      </div>
    </div>
  )
}
