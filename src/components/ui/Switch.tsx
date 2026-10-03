import { cn } from '../../lib/format'

/** iOS-style toggle, in charcoal rather than green to stay within the palette. */
export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-[26px] w-[44px] shrink-0 rounded-full transition-colors duration-200',
        checked ? 'bg-ink' : 'bg-black/[0.12]',
      )}
    >
      <span
        className={cn(
          'absolute top-[3px] left-[3px] size-5 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.2)] transition-transform duration-200',
          checked && 'translate-x-[18px]',
        )}
      />
    </button>
  )
}
