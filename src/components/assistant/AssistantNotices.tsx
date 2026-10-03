import { useEffect } from 'react'
import { useAssistant } from '../../assistant/context'
import { Icon } from '../ui/Icon'

/** Quiet confirmations of what the Application Assistant changed (only what the user asked for there). */
export function AssistantNotices() {
  const { notices, dismissNotice } = useAssistant()
  useEffect(() => {
    if (!notices.length) return
    const id = setTimeout(() => dismissNotice(notices[0].id), 8000)
    return () => clearTimeout(id)
  }, [notices, dismissNotice])
  if (!notices.length) return null
  return (
    <div className="pointer-events-none fixed bottom-4 left-4 z-50 flex max-w-[calc(100vw-2rem)] flex-col gap-2 sm:max-w-sm">
      {notices.map((n) => (
        <div key={n.id} role="status" className="animate-rise pointer-events-auto flex items-start gap-2 rounded-2xl bg-ink px-4 py-3 text-[13px] text-white shadow-lg">
          <span className="min-w-0 flex-1 break-words">{n.text}</span>
          <button type="button" aria-label="Dismiss" onClick={() => dismissNotice(n.id)} className="text-white/60 hover:text-white">
            <Icon name="close" className="size-3.5" />
          </button>
        </div>
      ))}
    </div>
  )
}
