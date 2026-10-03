import { useState } from 'react'
import { useI18n } from '../i18n/context'
import { jobActions, type ActionTarget } from '../lib/actions'
import { cn } from '../lib/format'
import type { Market } from '../lib/markets'
import { MessageSheet } from './MessageSheet'
import { Icon } from './ui/Icon'

interface JobActionsProps {
  job: ActionTarget & { location: string; jd: string }
  market: Market
  profile: string
  profileEmpty: boolean
  /** "pills" for compact cards, "rows" for the inset grouped list in a sheet. */
  variant?: 'pills' | 'rows'
}

/** Market-specific shortcuts: open on the local job board, the company site, or draft a recruiter message. */
export function JobActions({ job, market, profile, profileEmpty, variant = 'pills' }: JobActionsProps) {
  const { t } = useI18n()
  const [messageOpen, setMessageOpen] = useState(false)
  const actions = jobActions(job, market)

  const pill =
    'inline-flex h-7 items-center gap-1 rounded-full bg-black/[0.045] px-2.5 text-[12px] font-medium text-ink-2 transition-colors hover:bg-black/[0.08] hover:text-ink'
  const row =
    'flex min-h-11 w-full items-center gap-3 border-b border-black/[0.06] px-4 text-left text-[14px] text-[#0071e3] transition-colors last:border-0 hover:bg-black/[0.025]'

  return (
    <>
      <div className={cn(variant === 'pills' ? 'flex flex-wrap gap-1.5' : 'flex flex-col')}>
        {actions.map((a) =>
          a.kind === 'link' ? (
            <a key={a.id} href={a.href} target="_blank" rel="noreferrer" className={variant === 'pills' ? pill : row}>
              {variant === 'rows' && <span className="flex-1">{t(a.label)}</span>}
              {variant === 'pills' && t(a.label)}
              <Icon name="arrowUpRight" className={cn('shrink-0', variant === 'pills' ? 'size-3' : 'size-4 text-ink-3')} />
            </a>
          ) : (
            <button key={a.id} type="button" onClick={() => setMessageOpen(true)} className={variant === 'pills' ? pill : row}>
              {variant === 'rows' && <span className="flex-1">{t(a.label)}</span>}
              {variant === 'pills' && t(a.label)}
              <Icon name="sparkles" className={cn('shrink-0', variant === 'pills' ? 'size-3' : 'size-4 text-ink-3')} />
            </button>
          ),
        )}
      </div>
      {messageOpen && (
        <MessageSheet
          job={{ company: job.company, role: job.role, location: job.location, jd: job.jd }}
          market={market}
          profile={profile}
          profileEmpty={profileEmpty}
          onClose={() => setMessageOpen(false)}
        />
      )}
    </>
  )
}
