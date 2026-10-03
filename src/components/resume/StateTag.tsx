import { useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { cn } from '../../lib/format'
import type { ContentState, ResumeStatus } from '../../lib/resumes'
import { Icon, type IconName } from '../ui/Icon'

const STATE_ICON: Record<ContentState, IconName | null> = { draft: null, needs_review: 'warning', confirmed: 'check', locked: 'lock' }

/** Quiet, monochrome content-state label. */
export function StateTag({ state, className }: { state: ContentState; className?: string }) {
  const { t } = useI18n()
  const icon = STATE_ICON[state]
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-[11px] font-medium',
        state === 'draft' ? 'text-ink-3' : state === 'needs_review' ? 'text-ink' : 'text-ink-2',
        className,
      )}
    >
      {icon ? <Icon name={icon} className="size-3" /> : <span className="size-1.5 rounded-full border border-ink-3" />}
      {t(`cs.${state}` as MessageKey)}
    </span>
  )
}

export function ResumeStatusTag({ status }: { status: ResumeStatus }) {
  const { t } = useI18n()
  return (
    <span className={cn('inline-flex items-center gap-1 text-[11.5px]', status === 'up_to_date' ? 'text-ink-3' : 'font-medium text-ink')}>
      {status === 'locked' && <Icon name="lock" className="size-3" />}
      {(status === 'needs_review' || status === 'update_available') && <span className="size-1.5 rounded-full bg-ink" />}
      {t(`rs.${status}` as MessageKey)}
    </span>
  )
}
