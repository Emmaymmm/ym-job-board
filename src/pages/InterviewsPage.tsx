import { useState } from 'react'
import { useCalendar } from '../calendar/context'
import { formatDateLabel } from '../components/interview/format'
import { LearningsPanel } from '../components/interview/LearningsPanel'
import { QuestionBank } from '../components/interview/QuestionBank'
import { Empty } from '../components/interview/ui'
import { Button } from '../components/ui/Button'
import { Icon } from '../components/ui/Icon'
import { Segmented } from '../components/ui/Segmented'
import { useI18n } from '../i18n/context'
import type { MessageKey } from '../i18n/en'
import { useInterviews } from '../interview/context'
import { isPast, needsReview, scheduleOf, type InterviewFilter } from '../lib/interviews'
import { useMarket } from '../market/context'

type Tab = 'history' | 'questions' | 'learnings'

/** Interview history, the Question Bank and learnings across interviews. */
export function InterviewsPage({ onBack }: { onBack: () => void }) {
  const { t, locale } = useI18n()
  const { market } = useMarket()
  const { events } = useCalendar()
  const api = useInterviews()
  const [tab, setTab] = useState<Tab>(() => {
    const s = new URLSearchParams(location.hash.split('?')[1] ?? '').get('tab')
    return s === 'questions' || s === 'learnings' ? s : 'history'
  })
  const [filter, setFilter] = useState<InterviewFilter>('upcoming')
  const rows = api.interviews
    .filter((i) => i.market === market)
    .map((iv) => {
      const s = scheduleOf(iv, events)
      return { iv, s, past: isPast(s) }
    })
    .filter(({ iv, past }) =>
      filter === 'upcoming' ? !past && iv.status !== 'cancelled' && iv.status !== 'completed' && iv.status !== 'reviewed' : filter === 'completed' ? iv.status === 'completed' || iv.status === 'reviewed' : filter === 'needs_review' ? needsReview(iv, past) : true,
    )
    .sort((a, b) => (filter === 'upcoming' ? 1 : -1) * `${a.s.date || '9999'}${a.s.time}`.localeCompare(`${b.s.date || '9999'}${b.s.time}`))

  const statusLabel = (iv: (typeof rows)[number]['iv'], past: boolean) => {
    if (iv.status === 'reviewed' || iv.status === 'cancelled') return t(`ivst.${iv.status}` as MessageKey)
    if (iv.transcriptId) return t('iv.transcriptUploaded')
    if (past || iv.status === 'completed') return t('iv.needsReview')
    return t(`prep.${iv.gamePlan && iv.storyIds.length ? 'ready' : iv.gamePlan || iv.storyIds.length ? 'in_progress' : 'not_started'}` as MessageKey)
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pt-6 pb-24 sm:px-8">
      <button type="button" onClick={onBack} className="flex items-center gap-1 text-[13px] font-medium text-ink-2 hover:text-ink">
        <Icon name="chevronLeft" className="size-4" />
        {t('nav.board')}
      </button>
      <div className="mt-4 flex flex-wrap items-end gap-4">
        <h2 className="min-w-0 flex-1 text-[32px] leading-tight font-bold tracking-[-0.03em] text-ink">{t('ivp.title')}</h2>
        <Button variant="primary" icon="plus" onClick={() => api.openCreate({})}>
          {t('iv.new')}
        </Button>
      </div>
      <div className="mt-5 -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <Segmented<Tab>
          label={t('ivp.tabs')}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'history', label: t('ivp.history') },
            { value: 'questions', label: t('ivp.questions') },
            { value: 'learnings', label: t('ivp.learnings') },
          ]}
        />
      </div>

      <div className="mt-5">
        {tab === 'history' && (
          <div className="flex flex-col gap-4">
            <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
              <Segmented<InterviewFilter>
                label={t('ivp.filter')}
                size="sm"
                value={filter}
                onChange={setFilter}
                options={(['upcoming', 'completed', 'needs_review', 'all'] as const).map((f) => ({ value: f, label: t(`ivp.f.${f}` as MessageKey) }))}
              />
            </div>
            {rows.length === 0 ? (
              <Empty>{t('ivp.empty')}</Empty>
            ) : (
              <div className="overflow-hidden rounded-2xl bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
                {rows.map(({ iv, s, past }) => (
                  <button key={iv.id} type="button" onClick={() => api.openInterview(iv.id)} className="flex w-full min-w-0 items-center gap-3 border-b border-black/[0.05] px-4 py-3 text-left last:border-0 hover:bg-black/[0.015]">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14.5px] font-semibold text-ink">{iv.company || t('iv.untitled')}</p>
                      <p className="truncate text-[12.5px] text-ink-2">{[iv.role, t(`ivt.${iv.interviewType}` as MessageKey)].filter(Boolean).join(' · ')}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-[12.5px] text-ink">{s.date ? formatDateLabel(s.date, locale) : '—'}</p>
                      <p className="text-[12px] text-ink-3">{statusLabel(iv, past)}</p>
                    </div>
                    <Icon name="chevronRight" className="size-4 shrink-0 text-ink-3" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {tab === 'questions' && (
          <QuestionBank
            scope={null}
            onPractice={(q) => {
              const ivId = [q.interviewId, ...q.phrasings.map((p) => p.interviewId)].find((id) => id && api.interviews.some((i) => i.id === id))
              if (ivId) location.hash = `interview/${encodeURIComponent(ivId)}?s=practice&q=${encodeURIComponent(q.id)}`
            }}
          />
        )}
        {tab === 'learnings' && <LearningsPanel />}
      </div>
    </div>
  )
}
