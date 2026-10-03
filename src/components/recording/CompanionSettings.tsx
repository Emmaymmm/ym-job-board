import { useEffect, useState, type ReactNode } from 'react'
import { useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { useRecording } from '../../recording/context'
import { storageEstimate } from '../../shared/media/mediaStore'
import { fmtBytes, LANGUAGE_HINTS, type LanguageHint } from '../../shared/media/recording'
import { Group } from '../ui/Sheet'
import { Switch } from '../ui/Switch'

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center gap-3 border-b border-black/[0.06] px-4 py-2 text-[14px] last:border-0">
      <span className="min-w-0 flex-1 text-ink">{label}</span>
      <span className="min-w-0 text-right text-[13px] break-words text-ink-2">{children}</span>
    </div>
  )
}

/** Settings → Interview Companion: status in plain words, a few defaults, nothing technical. */
export function CompanionSettings() {
  const { t } = useI18n()
  const rec = useRecording()
  const { settings, setSettings, transcription } = rec
  const [space, setSpace] = useState<{ usage: number; available: number } | null>(null)
  useEffect(() => {
    void storageEstimate().then(setSpace)
  }, [rec.recordings.length])
  const { refreshTranscription } = rec
  useEffect(() => refreshTranscription(), [refreshTranscription])
  const stored = rec.recordings.filter((r) => r.localAssetRef).reduce((n, r) => n + r.fileSize, 0)

  return (
    <Group title={t('cs.title')} footer={t('cs.footer')}>
      <Row label={t('cs.support')}>{rec.support.supported ? t('cs.supported') : t(`err.${rec.support.reason ?? 'unsupported'}` as MessageKey)}</Row>
      <Row label={t('cs.mic')}>{t(`cs.mic.${rec.micPermission}` as MessageKey)}</Row>
      <Row label={t('cs.transcription')}>{transcription.configured ? `${t('cs.connected')} · ${transcription.label || transcription.provider}` : t('cs.notConfigured')}</Row>
      {transcription.configured && transcription.retention && <p className="border-b border-black/[0.06] px-4 py-2 text-[12px] leading-relaxed text-ink-3">{transcription.retention}</p>}
      {!transcription.configured && <p className="border-b border-black/[0.06] px-4 py-2 text-[12px] leading-relaxed text-ink-3">{t('cs.setup')}</p>}
      <div className="flex min-h-11 items-center gap-3 border-b border-black/[0.06] px-4 py-2 text-[14px]">
        <span className="min-w-0 flex-1 text-ink">{t('cs.keep')}</span>
        <Switch label={t('cs.keep')} checked={settings.keepAfterTranscription} onChange={(v) => setSettings((s) => ({ ...s, keepAfterTranscription: v }))} />
      </div>
      {!settings.keepAfterTranscription && <p className="border-b border-black/[0.06] px-4 py-2 text-[12px] leading-relaxed text-ink-3">{t('cs.keepOff', { n: settings.retentionDays })}</p>}
      <div className="flex min-h-11 items-center gap-3 border-b border-black/[0.06] px-4 py-2 text-[14px]">
        <label htmlFor="cs-lang" className="min-w-0 flex-1 text-ink">
          {t('cs.language')}
        </label>
        <select id="cs-lang" value={settings.languageHint} onChange={(e) => setSettings((s) => ({ ...s, languageHint: e.target.value as LanguageHint }))} className="rounded-lg bg-[#f5f5f7] px-2 py-1 text-[13px] focus:outline-none">
          {LANGUAGE_HINTS.map((l) => (
            <option key={l} value={l}>
              {t(`rec.lang.${l}` as MessageKey)}
            </option>
          ))}
        </select>
      </div>
      {transcription.capabilities.speakerDiarization && (
        <div className="flex min-h-11 items-center gap-3 border-b border-black/[0.06] px-4 py-2 text-[14px]">
          <span className="min-w-0 flex-1 text-ink">{t('cs.speakers')}</span>
          <Switch label={t('cs.speakers')} checked={settings.speakerSeparation} onChange={(v) => setSettings((s) => ({ ...s, speakerSeparation: v }))} />
        </div>
      )}
      <Row label={t('cs.storage')}>
        {t('cs.storageValue', { n: rec.recordings.filter((r) => r.localAssetRef).length, size: fmtBytes(stored) })}
        {space && ` · ${t('cs.free', { size: fmtBytes(space.available) })}`}
      </Row>
    </Group>
  )
}
