import { useI18n } from '../i18n/context'
import type { MessageKey } from '../i18n/en'
import type { ApplyState } from '../lib/autoApply'
import type { Job } from '../types/job'
import { cn } from '../lib/format'
import { Icon } from './ui/Icon'

const ORDER: ApplyState[] = ['review', 'needs_you', 'tailoring', 'confirmed', 'submitted']
const TONE: Record<ApplyState, string> = {
  review: 'bg-[#0071e3]/10 text-[#0062c4]',
  needs_you: 'bg-[#ff9500]/15 text-[#a05a00]',
  tailoring: 'bg-black/[0.05] text-ink-2',
  confirmed: 'bg-[#34c759]/15 text-[#1f7a3a]',
  submitted: 'bg-black/[0.04] text-ink-3',
}
const WEEK = 7 * 24 * 3600 * 1000

/** Dashboard: one-tap applications, those waiting for the user first. Hidden when there are none. */
export function ApplyQueue({ jobs, onOpen }: { jobs: Job[]; onOpen: (jobId: string) => void }) {
  const { t } = useI18n()
  const now = Date.now()
  const rows = jobs
    .filter((j) => j.autoApply && (j.autoApply.state !== 'submitted' || now - j.autoApply.submittedAt < WEEK))
    .sort((a, b) => ORDER.indexOf(a.autoApply!.state) - ORDER.indexOf(b.autoApply!.state) || b.autoApply!.updatedAt - a.autoApply!.updatedAt)
  if (!rows.length) return null
  const waiting = rows.filter((j) => j.autoApply!.state === 'review' || j.autoApply!.state === 'needs_you').length
  return (
    <section className="px-4 pb-7 sm:px-8" aria-labelledby="apply-queue-title">
      <div className="mb-3 flex items-center gap-2">
        <h2 id="apply-queue-title" className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
          {t('ot.queue')}
        </h2>
        {waiting > 0 && <span className="rounded-full bg-[#0071e3] px-2 py-0.5 text-[11px] font-semibold text-white">{t('ot.waiting', { n: waiting })}</span>}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {rows.slice(0, 8).map((j) => {
          const a = j.autoApply!
          const label = a.state === 'tailoring' && a.tailorBy === 'claude' ? t('ot.state.queued') : a.state === 'confirmed' || a.state === 'needs_you' ? t(`ot.state.${a.state}.${a.submitBy}` as MessageKey) : t(`ot.state.${a.state}` as MessageKey)
          return (
            <button key={j.id} type="button" onClick={() => onOpen(j.id)} className="flex min-h-14 min-w-0 items-center gap-3 rounded-xl bg-white px-3 py-2.5 text-left shadow-[0_0_0_1px_rgba(0,0,0,0.04)] hover:shadow-[0_4px_16px_-6px_rgba(0,0,0,0.1)]">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-medium text-ink">{j.company || '—'}</span>
                <span className="block truncate text-[12px] text-ink-2">{j.role}</span>
              </span>
              <span className={cn('shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-medium', TONE[a.state])}>{label}</span>
              <Icon name="chevronRight" className="size-4 shrink-0 text-ink-3" />
            </button>
          )
        })}
      </div>
    </section>
  )
}
