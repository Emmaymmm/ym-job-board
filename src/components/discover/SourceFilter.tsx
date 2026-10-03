import { useI18n } from '../../i18n/context'
import { cn } from '../../lib/format'
import type { SourceKind } from '../../lib/schemas'
import { kindLabel } from './labels'

interface SourceFilterProps {
  /** Source kinds enabled in Settings for the market; empty in All-market mode. */
  kinds: SourceKind[]
  value: SourceKind | 'all'
  onChange: (v: SourceKind | 'all') => void
  /** All-market mode shows a single "All Sources" chip. */
  allMarkets: boolean
}

/** Horizontally scrolling source chips, respecting Settings → Job Market toggles. */
export function SourceFilter({ kinds, value, onChange, allMarkets }: SourceFilterProps) {
  const { t } = useI18n()
  const chip = (active: boolean) =>
    cn(
      'h-8 shrink-0 rounded-full px-3.5 text-[12.5px] font-medium transition-all duration-200',
      active ? 'bg-ink text-white' : 'bg-white text-ink-2 shadow-[0_0_0_1px_rgba(0,0,0,0.08)] hover:text-ink',
    )
  return (
    <div role="group" aria-label={t('d.src.filter')} className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
      <button type="button" aria-pressed={value === 'all'} onClick={() => onChange('all')} className={chip(value === 'all')}>
        {allMarkets ? t('d.src.allSources') : t('d.src.all')}
      </button>
      {!allMarkets &&
        kinds.map((k) => (
          <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)} className={chip(value === k)}>
            {kindLabel(k, t)}
          </button>
        ))}
    </div>
  )
}
