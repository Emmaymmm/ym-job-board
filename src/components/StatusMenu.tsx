import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useI18n } from '../i18n/context'
import { STAGES } from '../lib/stages'
import { cn } from '../lib/format'
import type { StageId } from '../types/job'
import { Icon } from './ui/Icon'
import { StageDot } from './ui/StageDot'

interface StatusMenuProps {
  current: StageId
  onSelect: (stage: StageId) => void
}

const MENU_WIDTH = 208

/**
 * The "⋯" quick-move button on a card. The menu renders in a portal so it
 * isn't clipped by the scrolling column.
 */
export function StatusMenu({ current, onSelect }: StatusMenuProps) {
  const { t, lang } = useI18n()
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState({ top: 0, left: 0 })
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return
    const r = buttonRef.current.getBoundingClientRect()
    const menuHeight = STAGES.length * 36 + 40
    const top = r.bottom + 6 + menuHeight > window.innerHeight ? r.top - 6 - menuHeight : r.bottom + 6
    setPos({ top, left: Math.max(12, Math.min(r.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 12)) })
  }, [open])

  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    const onPointer = (e: PointerEvent) => {
      const t = e.target as Node
      if (!menuRef.current?.contains(t) && !buttonRef.current?.contains(t)) close()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [open])

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={t('menu.moveToStage')}
        aria-haspopup="menu"
        aria-expanded={open}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation()
          setOpen((o) => !o)
        }}
        className={cn(
          'grid size-7 place-items-center rounded-full text-ink-3 transition-all duration-200 hover:bg-black/5 hover:text-ink',
          open ? 'bg-black/5 text-ink opacity-100' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
        )}
      >
        <Icon name="more" className="size-4" />
      </button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            // Portals still bubble React events to the card; keep clicks and
            // drags inside the menu from opening or dragging the card.
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
            style={{ top: pos.top, left: pos.left, width: MENU_WIDTH }}
            className="animate-pop fixed z-50 rounded-2xl border border-black/5 bg-white/80 p-1.5 shadow-xl shadow-black/10 backdrop-blur-xl"
          >
            <p className="px-2.5 pt-1 pb-1.5 text-[11px] font-medium tracking-wide text-ink-3 uppercase">{t('menu.moveTo')}</p>
            {STAGES.map((s) => (
              <button
                key={s.id}
                type="button"
                role="menuitemradio"
                aria-checked={s.id === current}
                onClick={() => {
                  onSelect(s.id)
                  setOpen(false)
                }}
                className="flex h-9 w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-[13px] text-ink transition-colors hover:bg-black/[0.045]"
              >
                <StageDot stage={s.id} />
                <span className="flex-1">{s.label[lang]}</span>
                {s.id === current && <Icon name="check" className="size-3.5 text-ink-2" />}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  )
}
