import { useCareer } from '../../career/context'
import { useI18n } from '../../i18n/context'
import { cn } from '../../lib/format'
import { isManualAi } from '../../lib/api'

/** Says plainly whether AI is real, demo, or unavailable. */
export function AiModeBadge({ className }: { className?: string }) {
  const { t } = useI18n()
  const { mode } = useCareer()
  if (mode === 'loading') return null
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-[12px] text-ink-3', className)}>
      <span className={cn('size-1.5 rounded-full', mode === 'claude' ? 'bg-ink' : 'bg-ink-3/50')} />
      {t(mode === 'claude' ? (isManualAi() ? 'ai.manual' : 'ai.claude') : mode === 'demo' ? 'ai.demo' : 'ai.offline')}
    </span>
  )
}
