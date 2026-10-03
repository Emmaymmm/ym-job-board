import { useEffect, useState, type ReactNode } from 'react'
import { cn } from '../../lib/format'

interface SheetProps {
  onClose: () => void
  /** Navigation bar: [left, center, right]. */
  nav: [ReactNode, ReactNode, ReactNode]
  children: ReactNode
  className?: string
  as?: 'div' | 'form'
  onSubmit?: (e: React.FormEvent) => void
  onKeyDown?: (e: React.KeyboardEvent) => void
  labelledBy?: string
}

// Open sheets, innermost last, so Escape closes only the top one.
const openSheets: symbol[] = []

/** iOS-style modal sheet: slides up on phones, centred card on larger screens. */
export function Sheet({ onClose, nav, children, className, as: As = 'div', onSubmit, onKeyDown, labelledBy }: SheetProps) {
  const [id] = useState(() => Symbol('sheet'))

  useEffect(() => {
    openSheets.push(id)
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    return () => {
      openSheets.splice(openSheets.indexOf(id), 1)
      document.body.style.overflow = overflow
    }
  }, [id])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openSheets.at(-1) === id) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [id, onClose])

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center sm:p-6">
      <div className="animate-fade absolute inset-0 bg-black/20 backdrop-blur-[6px]" onClick={onClose} />
      <As
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        onSubmit={onSubmit}
        onKeyDown={onKeyDown}
        className={cn(
          'animate-sheet relative flex max-h-[92dvh] w-full max-w-[520px] flex-col overflow-hidden rounded-t-[28px] bg-[#f2f2f7]/95 shadow-2xl shadow-black/20 backdrop-blur-2xl transition-[max-width] duration-300 sm:rounded-[28px]',
          className,
        )}
      >
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-black/[0.06] px-3 py-3">
          <div className="justify-self-start">{nav[0]}</div>
          <div>{nav[1]}</div>
          <div className="justify-self-end">{nav[2]}</div>
        </div>
        {children}
      </As>
    </div>
  )
}

export function NavButton({ children, strong, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { strong?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        'rounded-full px-3 py-1.5 text-[15px] text-[#0071e3] transition-all hover:bg-[#0071e3]/[0.07] disabled:text-ink-3/60 disabled:hover:bg-transparent',
        strong && 'font-semibold',
      )}
    >
      {children}
    </button>
  )
}

/** Inset grouped list container, as in iOS Settings. */
export function Group({ title, footer, children }: { title?: string; footer?: ReactNode; children: ReactNode }) {
  return (
    <div>
      {title && <p className="px-4 pb-1.5 text-[12px] font-medium tracking-wide text-ink-3 uppercase">{title}</p>}
      <div className="overflow-hidden rounded-2xl bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.03)]">{children}</div>
      {footer && <p className="px-4 pt-1.5 text-[12px] leading-relaxed text-ink-3">{footer}</p>}
    </div>
  )
}
