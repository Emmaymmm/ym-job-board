import { useState } from 'react'
import { useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { LinkButton } from '../interview/ui'

/** A recorder error in plain words, with Try Again and browser-settings help where they apply. */
export function RecorderErrorNote({ code, onRetry }: { code: string; onRetry?: () => void }) {
  const { t } = useI18n()
  const [help, setHelp] = useState(false)
  if (!code) return null
  return (
    <div role="alert" className="mt-2 rounded-xl bg-[#fbefee] px-3 py-2.5 text-[13px] text-[#a2524b]">
      <p>{t(`err.${code}` as MessageKey)}</p>
      {(code === 'permission_denied' || code === 'no_device' || code === 'device_busy') && (
        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
          {onRetry && <LinkButton onClick={onRetry}>{t('rec.tryAgain')}</LinkButton>}
          {code === 'permission_denied' && <LinkButton onClick={() => setHelp((h) => !h)}>{t('rec.openSettings')}</LinkButton>}
        </div>
      )}
      {help && <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-2">{t('rec.settingsHelp')}</p>}
    </div>
  )
}
