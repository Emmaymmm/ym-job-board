import { useState } from 'react'
import { useI18n } from '../../i18n/context'
import { currentPage, sendFeedback } from '../../lib/beta'
import { cn } from '../../lib/format'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { NavButton, Sheet } from '../ui/Sheet'

/** Beta only: a quiet button that opens a short feedback form. */
export function FeedbackButton() {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-[13px] font-medium text-ink-2 shadow-[0_0_0_1px_rgba(0,0,0,0.06),0_4px_14px_rgba(0,0,0,0.08)] transition-all hover:text-ink"
      >
        <Icon name="chat" className="size-4" />
        {t('feedback.button')}
      </button>
      {open && <FeedbackSheet onClose={() => setOpen(false)} />}
    </>
  )
}

function FeedbackSheet({ onClose }: { onClose: () => void }) {
  const { t, lang } = useI18n()
  const [rating, setRating] = useState<number | null>(null)
  const [message, setMessage] = useState('')
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle')

  const send = async () => {
    setStatus('sending')
    const ok = await sendFeedback({ message, rating, page: currentPage(), lang })
    setStatus(ok ? 'sent' : 'failed')
  }

  return (
    <Sheet
      onClose={onClose}
      labelledBy="feedback-title"
      nav={[
        <NavButton key="l" onClick={onClose}>
          {status === 'sent' ? t('modal.done') : t('modal.cancel')}
        </NavButton>,
        <h2 key="c" id="feedback-title" className="text-[15px] font-semibold text-ink">
          {t('feedback.title')}
        </h2>,
        <span key="r" />,
      ]}
    >
      {status === 'sent' ? (
        <p className="flex items-center gap-2.5 px-5 py-8 text-[14px] text-ink">
          <Icon name="check" className="size-5 text-[#248a3d]" />
          {t('feedback.sent')}
        </p>
      ) : (
        <div className="flex flex-col gap-4 overflow-y-auto px-4 pt-5 pb-6 sm:px-5">
          <div className="flex flex-col gap-2">
            <p className="px-1 text-[13px] text-ink">{t('feedback.rating')}</p>
            <div className="grid grid-cols-5 gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={rating === n}
                  onClick={() => setRating(rating === n ? null : n)}
                  className={cn(
                    'rounded-xl py-2.5 text-[15px] font-medium tabular-nums transition-all',
                    rating === n ? 'bg-ink text-white' : 'bg-white text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.04)] hover:bg-[#fafafa]',
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
            <div className="flex justify-between px-1 text-[12px] text-ink-3">
              <span>{t('feedback.ratingLow')}</span>
              <span>{t('feedback.ratingHigh')}</span>
            </div>
          </div>
          <textarea
            id="feedback-message"
            rows={5}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={t('feedback.message')}
            className="block w-full resize-y rounded-2xl bg-white px-4 py-3 text-[14px] leading-relaxed text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.03)] placeholder:text-ink-3/70 focus:shadow-[0_0_0_3px_rgba(0,113,227,0.18)] focus:outline-none"
          />
          {status === 'failed' && (
            <p className="flex gap-2 text-[13px] text-[#a2524b]">
              <Icon name="warning" className="mt-0.5 size-4 shrink-0" />
              {t('feedback.failed')}
            </p>
          )}
          <Button variant="primary" loading={status === 'sending'} disabled={!message.trim() && rating === null} onClick={send} className="self-start">
            {t('feedback.send')}
          </Button>
        </div>
      )}
    </Sheet>
  )
}
