import { useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { useInterviews } from '../../interview/context'
import { prepStatus } from '../../lib/interviews'
import { hostname } from '../../lib/format'
import { isPrepared } from '../../lib/stories'
import { STAGE_META } from '../../lib/stages'
import { Icon } from '../ui/Icon'
import { Group } from '../ui/Sheet'
import { whenText } from './format'
import type { WorkspaceCtx, WorkspaceSection } from './types'
import { LinkButton } from './ui'

interface Action {
  label: string
  go: WorkspaceSection
  questionId?: string
}

export function OverviewSection({ ctx, onOpenApplication }: { ctx: WorkspaceCtx; onOpenApplication: (jobId: string) => void }) {
  const { t, lang, locale } = useI18n()
  const api = useInterviews()
  const { iv, job, opp, resume, schedule, past, selectedStories, questions } = ctx
  const attempts = api.practice.attempts.filter((a) => a.interviewId === iv.id)
  const transcript = api.transcripts.find((x) => x.id === iv.transcriptId)
  const review = api.reviews.find((x) => x.id === iv.reviewId)
  const prep = prepStatus(iv, attempts.length)

  // Next steps, from what actually exists — never more than three.
  const actions: Action[] = []
  if (iv.status !== 'cancelled') {
    if (!iv.gamePlan && !past) actions.push({ label: t('na.iv.plan'), go: 'plan' })
    if (!iv.storyIds.length && !past) actions.push({ label: t('na.iv.stories'), go: 'stories' })
    const unready = selectedStories.find((s) => !isPrepared(s))
    if (unready && !past) actions.push({ label: t('na.iv.story', { story: unready.title }), go: 'stories' })
    const unpracticed = questions.find((q) => !attempts.some((a) => a.questionId === q.id))
    if (unpracticed && !past) actions.push({ label: t('na.iv.practice', { q: unpracticed.displayQuestion }), go: 'practice', questionId: unpracticed.id })
    if (past && !transcript) actions.push({ label: t('na.iv.transcript'), go: 'transcript' })
    if (transcript && !review) actions.push({ label: t('na.iv.review'), go: 'review' })
    const retry = review?.questions.find((q) => q.issues.length && !attempts.some((a) => a.questionId === q.questionId && a.createdAt > review.updatedAt))
    if (retry) actions.push({ label: t('na.iv.retry', { q: retry.question.slice(0, 60) }), go: 'review' })
  }

  const row = 'flex min-h-11 items-center gap-3 border-b border-black/[0.06] px-4 py-2 last:border-0'
  const label = 'w-32 shrink-0 text-[13.5px] text-ink-2'
  const value = 'min-w-0 flex-1 text-right text-[13.5px] break-words text-ink'

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-6">
        {actions.length > 0 && (
          <Group title={t('iv.nextAction')}>
            {actions.slice(0, 3).map((a, i) => (
              <button key={i} type="button" onClick={() => ctx.goto(a.go, a.questionId)} className={`${row} w-full text-left hover:bg-black/[0.02]`}>
                <Icon name="arrowUpRight" className="size-4 text-ink-3" />
                <span className="min-w-0 flex-1 text-[14px] break-words text-ink">{a.label}</span>
                <Icon name="chevronRight" className="size-4 text-ink-3" />
              </button>
            ))}
          </Group>
        )}

        <Group title={t('iv.details')}>
          <div className={row}>
            <span className={label}>{t('field.company')}</span>
            <span className={value}>{iv.company || '—'}</span>
          </div>
          <div className={row}>
            <span className={label}>{t('field.role')}</span>
            <span className={value}>{iv.role || '—'}</span>
          </div>
          <div className={row}>
            <span className={label}>{t('iv.f.round')}</span>
            <span className={value}>{iv.round || '—'}</span>
          </div>
          <div className={row}>
            <span className={label}>{t('iv.f.type')}</span>
            <span className={value}>{t(`ivt.${iv.interviewType}` as MessageKey)}</span>
          </div>
          <div className={row}>
            <span className={label}>{t('iv.f.when')}</span>
            <span className={value}>
              {whenText(schedule, t, locale)}
              {schedule.date && schedule.time && <span className="text-ink-3"> · {t('iv.minutes', { n: schedule.duration })}</span>}
            </span>
          </div>
          <div className={row}>
            <span className={label}>{t('iv.f.language')}</span>
            <span className={value}>{iv.language === 'mixed' ? t('iv.mixed') : iv.language === 'zh' ? '中文' : 'English'}</span>
          </div>
          {(iv.interviewerName || iv.interviewerRole) && (
            <div className={row}>
              <span className={label}>{t('iv.f.interviewer')}</span>
              <span className={value}>{[iv.interviewerName, iv.interviewerRole].filter(Boolean).join(' · ')}</span>
            </div>
          )}
          {iv.meetingUrl && (
            <div className={row}>
              <span className={label}>{t('iv.f.meeting')}</span>
              <a href={iv.meetingUrl} target="_blank" rel="noreferrer" className={`${value} font-medium text-[#0071e3]`}>
                {hostname(iv.meetingUrl)}
              </a>
            </div>
          )}
          <div className={row}>
            <span className={label}>{t('iv.f.calendar')}</span>
            <span className={value}>{iv.calendarEventId ? t('iv.inCalendar') : t('iv.notInCalendar')}</span>
          </div>
        </Group>

        <Group title={t('iv.status')} footer={t('iv.statusHint')}>
          <div className="flex flex-wrap gap-x-5 gap-y-2 px-4 py-3">
            <span className="text-[13.5px] text-ink">{t(`ivst.${iv.status}` as MessageKey)}</span>
            {iv.status !== 'completed' && iv.status !== 'reviewed' && iv.status !== 'cancelled' && (
              <LinkButton onClick={() => ctx.update({ status: 'completed', completedAt: Date.now() })}>{t('iv.markCompleted')}</LinkButton>
            )}
            {iv.status !== 'cancelled' && iv.status !== 'reviewed' && <LinkButton onClick={() => ctx.update({ status: 'cancelled' })}>{t('iv.cancel')}</LinkButton>}
            {(iv.status === 'cancelled' || iv.status === 'completed' || iv.status === 'reviewed') && <LinkButton onClick={() => ctx.update({ status: 'scheduled', completedAt: 0 })}>{t('iv.reopen')}</LinkButton>}
          </div>
        </Group>
      </div>

      <div className="flex min-w-0 flex-col gap-6">
        <Group title={t('iv.application')}>
          {job ? (
            <>
              <button type="button" onClick={() => onOpenApplication(job.id)} className={`${row} w-full text-left hover:bg-black/[0.02]`}>
                <span className="min-w-0 flex-1 truncate text-[14px] text-ink">
                  {job.company} — {job.role}
                </span>
                <span className="inline-flex items-center gap-1 text-[12.5px] text-ink-2">
                  <span className={`size-1.5 rounded-full ${STAGE_META[job.status].dot}`} />
                  {STAGE_META[job.status].label[lang]}
                </span>
                <Icon name="chevronRight" className="size-4 text-ink-3" />
              </button>
              <div className={row}>
                <span className={label}>{t('iv.resumeUsed')}</span>
                <span className={value}>{resume?.name || t('iv.noResume')}</span>
              </div>
              <div className={row}>
                <span className={label}>{t('iv.jdSource')}</span>
                <span className={value}>{ctx.jd.trim() ? (opp ? opp.sourceName || hostname(opp.sourceUrl) || t('iv.jdDiscover') : job.source || t('iv.jdPasted')) : t('iv.noJd')}</span>
              </div>
            </>
          ) : (
            <p className="px-4 py-3 text-[13px] text-ink-3">{t('iv.noApplicationHint')}</p>
          )}
        </Group>

        <Group title={t('iv.prep')} footer={t(`prep.${prep}` as MessageKey)}>
          {(
            [
              ['plan', t('ivs.plan'), iv.gamePlan ? t('iv.ready') : t('iv.notYet')],
              ['stories', t('iv.storiesSelected'), String(selectedStories.length)],
              ['questions', t('iv.questionsPrepared'), t('iv.ofN', { n: questions.filter((q) => q.currentAnswer.trim() || attempts.some((a) => a.questionId === q.id)).length, m: questions.length })],
              ['practice', t('iv.practiceAttempts'), String(attempts.length)],
              ['transcript', t('ivs.transcript'), transcript ? t('iv.added') : t('iv.none')],
              ['review', t('ivs.review'), review ? t(review.engine === 'manual' ? 'iv.notesOnly' : 'iv.done') : t('iv.none')],
            ] as Array<[WorkspaceSection, string, string]>
          ).map(([go, k, v]) => (
            <button key={go} type="button" onClick={() => ctx.goto(go)} className={`${row} w-full text-left hover:bg-black/[0.02]`}>
              <span className="min-w-0 flex-1 text-[14px] text-ink">{k}</span>
              <span className="text-[13px] text-ink-2">{v}</span>
              <Icon name="chevronRight" className="size-4 text-ink-3" />
            </button>
          ))}
        </Group>
      </div>
    </div>
  )
}
