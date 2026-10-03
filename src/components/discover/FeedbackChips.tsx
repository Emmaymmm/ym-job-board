import { useState } from 'react'
import { useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { FEEDBACK_TAGS, type FeedbackTag } from '../../lib/feedback'
import { cn } from '../../lib/format'

/** Explicit feedback for the Job Agent ("Too sales-heavy", "More like this"…). */
export function FeedbackChips({ onSelect, compact }: { onSelect: (tag: FeedbackTag) => void; compact?: boolean }) {
  const { t } = useI18n()
  const [sent, setSent] = useState<FeedbackTag | null>(null)
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {FEEDBACK_TAGS.map((tag) => (
        <button
          key={tag}
          type="button"
          disabled={!!sent}
          onClick={() => {
            setSent(tag)
            onSelect(tag)
          }}
          className={cn(
            'rounded-full px-2.5 text-[12px] font-medium transition-colors disabled:cursor-default',
            compact ? 'h-7' : 'h-8',
            sent === tag ? 'bg-ink text-white' : 'bg-black/[0.045] text-ink-2 enabled:hover:bg-black/[0.08] enabled:hover:text-ink disabled:opacity-50',
          )}
        >
          {t(`d.fb.${tag}` as MessageKey)}
        </button>
      ))}
      {sent && <span className="text-[12px] text-ink-3">{t('d.fb.thanks')}</span>}
    </div>
  )
}
