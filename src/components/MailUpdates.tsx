import { useState } from 'react'
import { useI18n } from '../i18n/context'
import { STAGE_META } from '../lib/stages'
import { cn } from '../lib/format'
import type { MailRow } from '../lib/useMailUpdates'
import type { Job } from '../types/job'
import { Icon } from './ui/Icon'

const SHOW = 4

interface Props {
  jobs: Job[]
  pending: MailRow[]
  recent: MailRow[]
  onOpen: (job: Job) => void
  onLink: (entryId: string, jobId: string) => void
  onAdd: (entryId: string) => void
  onIgnore: (entryId: string) => void
  onUndo: (entryId: string) => void
}

const card = 'rounded-xl bg-white px-3 py-2.5 shadow-[0_0_0_1px_rgba(0,0,0,0.04)]'
const smallBtn = 'min-h-8 rounded-full px-3 text-[12px] font-medium'

/** Dashboard: what Claude found in the job emails. Hidden when there is nothing to show. */
export function MailUpdates({ jobs, pending, recent, onOpen, onLink, onAdd, onIgnore, onUndo }: Props) {
  const { t, lang } = useI18n()
  const [all, setAll] = useState(false)
  if (!pending.length && !recent.length) return null
  const shown = all ? recent : recent.slice(0, SHOW)

  return (
    <section className="px-4 pb-7 sm:px-8" aria-labelledby="mail-updates-title">
      <div className="mb-1 flex items-center gap-2">
        <h2 id="mail-updates-title" className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
          {t('mail.title')}
        </h2>
        {pending.length > 0 && <span className="rounded-full bg-[#ff9500] px-2 py-0.5 text-[11px] font-semibold text-white">{t('ot.waiting', { n: pending.length })}</span>}
      </div>
      <p className="mb-3 text-[12px] text-ink-3">{t('mail.sub')}</p>

      {pending.length > 0 && (
        <div className="mb-4">
          <h3 className="mb-1 text-[13px] font-semibold text-ink">{t('mail.pending')}</h3>
          <p className="mb-2 text-[12px] text-ink-3">{t('mail.pendingHint')}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {pending.map(({ update: u }) => {
              const options = [...jobs].sort((a, b) => Number(u.candidates.includes(b.id)) - Number(u.candidates.includes(a.id)) || a.company.localeCompare(b.company))
              return (
                <div key={u.id} className={cn(card, 'flex min-w-0 flex-col gap-2')}>
                  <div className="min-w-0">
                    <span className="block truncate text-[13.5px] font-medium text-ink">
                      {u.company}
                      {u.role && <span className="font-normal text-ink-2"> · {u.role}</span>}
                    </span>
                    {u.note && <span className="block text-[12px] text-ink-2">{u.note}</span>}
                    <span className="block text-[11.5px] text-ink-3">
                      {u.mailDate}
                      {u.mailbox && ` · ${t('mail.from', { box: u.mailbox })}`}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={t('mail.pick')}
                      className="min-h-8 w-full min-w-0 max-w-full rounded-full sm:w-auto sm:flex-1 bg-black/[0.04] px-3 text-[12px] text-ink"
                      value=""
                      onChange={(e) => e.target.value && onLink(u.id, e.target.value)}
                    >
                      <option value="">{t('mail.pick')}</option>
                      {options.map((j) => (
                        <option key={j.id} value={j.id}>
                          {j.company} · {j.role}
                        </option>
                      ))}
                    </select>
                    <button type="button" className={cn(smallBtn, 'bg-[#0071e3] text-white')} onClick={() => onAdd(u.id)}>
                      {t('mail.addNew')}
                    </button>
                    <button type="button" className={cn(smallBtn, 'bg-black/[0.04] text-ink-2')} onClick={() => onIgnore(u.id)}>
                      {t('mail.ignore')}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {recent.length > 0 && (
        <div>
          <h3 className="mb-2 text-[13px] font-semibold text-ink">{t('mail.recent')}</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {shown.map(({ update: u, done, job }) => {
              const added = done?.action === 'added'
              const stage = STAGE_META[job!.status]
              return (
                <div key={u.id} className={cn(card, 'flex min-h-14 min-w-0 items-center gap-3')}>
                  <button type="button" onClick={() => onOpen(job!)} className="min-w-0 flex-1 text-left">
                    <span className="block truncate text-[13.5px] font-medium text-ink">
                      {job!.company}
                      {job!.role && <span className="font-normal text-ink-2"> · {job!.role}</span>}
                    </span>
                    <span className="line-clamp-2 block text-[12px] text-ink-2">{u.note || u.mailDate}</span>
                  </button>
                  <span className={cn('shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-medium', stage.tint, stage.text)}>
                    {added ? `${t('mail.added')} · ${stage.label[lang]}` : `→ ${stage.label[lang]}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => onUndo(u.id)}
                    className={cn(smallBtn, 'shrink-0 bg-black/[0.04] text-ink-2 hover:text-ink')}
                    aria-label={`${added ? t('mail.remove') : t('mail.undo')} ${job!.company}`}
                  >
                    {added ? t('mail.remove') : t('mail.undo')}
                  </button>
                </div>
              )
            })}
          </div>
          {recent.length > SHOW && (
            <button type="button" onClick={() => setAll(!all)} className="mt-2 inline-flex items-center gap-1 text-[12.5px] font-medium text-[#0062c4]">
              {all ? t('mail.showLess') : t('mail.showAll', { n: recent.length })}
              <Icon name={all ? 'chevronLeft' : 'chevronRight'} className="size-3.5" />
            </button>
          )}
        </div>
      )}
    </section>
  )
}
