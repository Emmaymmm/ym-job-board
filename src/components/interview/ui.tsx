import { useEffect, useRef, type ReactNode } from 'react'
import { useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { cn } from '../../lib/format'
import type { PracticeCheck } from '../../lib/practice'
import { Icon } from '../ui/Icon'

/** White card with an optional small-caps title and a right-hand action. */
export function Card({ title, action, children, footer, className }: { title?: ReactNode; action?: ReactNode; children: ReactNode; footer?: ReactNode; className?: string }) {
  return (
    <section className={cn('min-w-0 rounded-2xl bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.04)]', className)}>
      {(title || action) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-3.5">
          {title && <h3 className="min-w-0 flex-1 text-[12px] font-medium tracking-wide text-ink-3 uppercase">{title}</h3>}
          {action}
        </div>
      )}
      <div className="px-4 pt-2 pb-4">{children}</div>
      {footer && <div className="border-t border-black/[0.05] px-4 py-2.5 text-[12px] leading-relaxed text-ink-3">{footer}</div>}
    </section>
  )
}

export function Bullets({ items, className }: { items: ReactNode[]; className?: string }) {
  if (!items.length) return null
  return (
    <ul className={cn('flex flex-col gap-1.5 text-[13.5px] leading-relaxed text-ink', className)}>
      {items.map((x, i) => (
        <li key={i} className="flex min-w-0 gap-2">
          <span className="mt-[9px] size-1 shrink-0 rounded-full bg-ink-3/60" />
          <span className="min-w-0 break-words">{x}</span>
        </li>
      ))}
    </ul>
  )
}

export function Chip({ children, active, onClick, className }: { children: ReactNode; active?: boolean; onClick?: () => void; className?: string }) {
  const cls = cn('inline-flex h-7 max-w-full items-center gap-1 rounded-full px-2.5 text-[12px] font-medium transition-colors', active ? 'bg-ink text-white' : 'bg-black/[0.045] text-ink-2', onClick && !active && 'hover:text-ink', className)
  return onClick ? (
    <button type="button" aria-pressed={active} onClick={onClick} className={cls}>
      {children}
    </button>
  ) : (
    <span className={cls}>{children}</span>
  )
}

/** Textarea that grows with its content. */
export function AutoText({ value, onChange, placeholder, minRows = 3, className, id, autoFocus }: { value: string; onChange: (v: string) => void; placeholder?: string; minRows?: number; className?: string; id?: string; autoFocus?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.max(el.scrollHeight, minRows * 22 + 16)}px`
  }, [value, minRows])
  return (
    <textarea
      ref={ref}
      id={id}
      autoFocus={autoFocus}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={cn('block w-full resize-none overflow-hidden rounded-xl bg-[#f5f5f7] px-3 py-2 text-[13.5px] leading-relaxed text-ink placeholder:text-ink-3/70 focus:bg-white focus:shadow-[0_0_0_1px_rgba(0,0,0,0.1)] focus:outline-none', className)}
    />
  )
}

/** Says where a result came from: Claude or demo rules. */
export function EngineNote({ engine, className }: { engine: 'ai' | 'demo' | 'manual'; className?: string }) {
  const { t } = useI18n()
  if (engine === 'manual') return null
  return <span className={cn('text-[11.5px] text-ink-3', className)}>{t(engine === 'ai' ? 'iv.byClaude' : 'iv.byDemo')}</span>
}

const STATUS_ICON = { clear: 'check', improve: 'arrowUp', unclear: 'warning' } as const

/** Dimension-by-dimension feedback. Monochrome; no scores, no red/green verdicts. */
export function Checks({ checks }: { checks: PracticeCheck[] }) {
  const { t } = useI18n()
  if (!checks.length) return null
  return (
    <div className="flex flex-col divide-y divide-black/[0.05]">
      {checks.map((c, i) => (
        <div key={i} className="flex min-w-0 gap-3 py-2">
          <span className={cn('mt-0.5 grid size-5 shrink-0 place-items-center rounded-full', c.status === 'clear' ? 'bg-black/[0.045] text-ink-3' : 'bg-ink/[0.08] text-ink')}>
            <Icon name={STATUS_ICON[c.status]} className="size-3" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium text-ink-2">
              {t(`dim.${c.dimension}` as MessageKey)}
              <span className="ml-2 font-normal text-ink-3">{t(`chk.${c.status}` as MessageKey)}</span>
            </p>
            <p className="text-[13px] leading-relaxed break-words text-ink">{c.note}</p>
          </div>
        </div>
      ))}
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl border border-dashed border-black/[0.08] px-4 py-4 text-[13px] leading-relaxed text-ink-3">{children}</p>
}

export function ErrorText({ children }: { children: ReactNode }) {
  return children ? <p className="text-[12.5px] text-[#a2524b]">{children}</p> : null
}

/** Small text button in the system blue. */
export function LinkButton({ children, onClick, disabled, className }: { children: ReactNode; onClick: () => void; disabled?: boolean; className?: string }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={cn('text-[12.5px] font-medium text-[#0071e3] hover:underline disabled:text-ink-3 disabled:no-underline', className)}>
      {children}
    </button>
  )
}
