import { cn } from '../../lib/format'
import { Icon, type IconName } from './Icon'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

const variants: Record<Variant, string> = {
  primary: 'bg-ink text-white shadow-sm shadow-black/10 hover:bg-black hover:shadow-md hover:-translate-y-px',
  secondary: 'bg-white text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.08)] hover:bg-[#fafafa] hover:shadow-[0_0_0_1px_rgba(0,0,0,0.12)]',
  ghost: 'text-ink-2 hover:bg-black/[0.05] hover:text-ink',
  danger: 'text-[#d70015] hover:bg-[#d70015]/[0.06]',
}

export function Button({
  variant = 'secondary',
  icon,
  loading,
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; icon?: IconName; loading?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      disabled={props.disabled || loading}
      className={cn(
        'inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-[13px] font-medium transition-all duration-300 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45',
        variants[variant],
        className,
      )}
    >
      {loading ? <Spinner /> : icon && <Icon name={icon} className="size-4" />}
      {children}
    </button>
  )
}

export function Spinner({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn('size-4 animate-spin', className)} aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2.5" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}
