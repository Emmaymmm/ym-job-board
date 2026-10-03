import { useI18n } from '../../i18n/context'
import { useInterviews } from '../../interview/context'
import { useRecording } from '../../recording/context'
import { LiveControls } from './RecordingCard'

/** Always visible while a recording runs, on every page — recording is never hidden. */
export function RecordingBar() {
  const { t } = useI18n()
  const rec = useRecording()
  const { interviews } = useInterviews()
  if (rec.live.status === 'idle') return null
  const iv = interviews.find((i) => i.id === rec.live.interviewId)
  const label = [rec.live.purpose === 'practice' ? t('rec.practice') : '', iv?.company, iv?.round].filter(Boolean).join(' · ')
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
      <div className="pointer-events-auto w-full max-w-xl rounded-2xl bg-white px-3 py-2 shadow-[0_8px_30px_rgba(0,0,0,0.12),0_0_0_1px_rgba(0,0,0,0.06)]" role="region" aria-label={t('rec.barLabel')}>
        <LiveControls label={label} compact />
        <p className="mt-1 text-[11.5px] text-ink-3">{t('rec.tabNote')}</p>
      </div>
    </div>
  )
}
