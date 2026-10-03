import { useEffect } from 'react'
import { useI18n } from '../../i18n/context'
import { Button } from '../ui/Button'

/** One-time, concise disclosure before the first recording. Recording starts only after Continue. */
export function RecordingConsent({ onContinue, onCancel }: { onContinue: () => void; onCancel: () => void }) {
  const { t } = useI18n()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-4" role="presentation" onClick={onCancel}>
      <div role="dialog" aria-modal="true" aria-labelledby="rec-consent-title" className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h2 id="rec-consent-title" className="text-[16px] font-semibold text-ink">
          {t('rec.consent.title')}
        </h2>
        <p className="mt-2 text-[13.5px] leading-relaxed text-ink-2">{t('rec.consent.body')}</p>
        <p className="mt-2 text-[13.5px] leading-relaxed text-ink-2">{t('rec.consent.only')}</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={onCancel}>{t('modal.cancel')}</Button>
          <Button autoFocus variant="primary" onClick={onContinue}>
            {t('rec.consent.continue')}
          </Button>
        </div>
      </div>
    </div>
  )
}
