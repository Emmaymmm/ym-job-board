import { cn } from '../../lib/format'
import { Icon, type IconName } from './Icon'

interface SegmentedProps<T extends string> {
  value: T
  onChange: (value: T) => void
  options: ReadonlyArray<{ value: T; label: string; icon?: IconName; badge?: number }>
  size?: 'sm' | 'md'
  label: string
  /** Stretch to the container width, with labels always shown (for a phone tab bar). */
  full?: boolean
}

/** Apple segmented control. */
export function Segmented<T extends string>({ value, onChange, options, size = 'md', label, full }: SegmentedProps<T>) {
  return (
    <div role="tablist" aria-label={label} className={cn('rounded-[11px] bg-black/[0.055] p-[3px]', full ? 'flex w-full' : 'inline-flex')}>
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'flex items-center justify-center gap-1.5 rounded-[9px] font-medium whitespace-nowrap transition-all duration-200',
              full && 'min-w-0 flex-auto px-2',
              size === 'sm' ? 'h-7 text-[12.5px]' : 'h-8 text-[13px]',
              !full && (size === 'sm' ? 'px-3' : 'px-3.5'),
              active ? 'bg-white text-ink shadow-[0_1px_3px_rgba(0,0,0,0.1),0_0_0_0.5px_rgba(0,0,0,0.04)]' : 'text-ink-2 hover:text-ink',
            )}
          >
            {o.icon && !full && <Icon name={o.icon} className="size-3.5" />}
            <span className={cn(o.icon && !full && 'max-sm:hidden', full && 'truncate')}>{o.label}</span>
            {!!o.badge && (
              <span className="min-w-4 rounded-full bg-[#0071e3] px-1 text-[10px] leading-4 font-semibold text-white tabular-nums">
                {o.badge}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
