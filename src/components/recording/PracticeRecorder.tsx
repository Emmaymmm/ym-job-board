import { useState } from 'react'
import { errorText, useI18n } from '../../i18n/context'
import { useRecording } from '../../recording/context'
import { fmtClock } from '../../shared/media/recording'
import { LinkButton } from '../interview/ui'
import { RecorderErrorNote } from './RecorderErrorNote'
import { useStartRecording } from './useStartRecording'

/**
 * Answer one practice question by voice with the same recording service as real
 * interviews (purpose "practice", so it never reaches an interview review).
 */
export function PracticeRecorder({ interviewId, questionId, onAnswer }: { interviewId: string; questionId: string; onAnswer: (x: { recordingId: string; seconds: number; text: string | null }) => void }) {
  const { t } = useI18n()
  const rec = useRecording()
  const { request, consent, error: startError, retry } = useStartRecording()
  const [error, setError] = useState('')
  const [used, setUsed] = useState<string[]>([])
  const live = rec.live.status !== 'idle' && rec.live.purpose === 'practice' && rec.live.questionId === questionId
  const latest = rec.recordings.filter((r) => r.purpose === 'practice' && r.questionId === questionId && r.localAssetRef && (r.status === 'stopped' || r.status === 'ready' || r.status === 'failed' || r.status === 'processing') && !used.includes(r.id)).sort((a, b) => b.createdAt - a.createdAt)[0]
  const busy = latest ? !!rec.progress[latest.id] : false

  if (live) return <p className="mt-2 text-[12.5px] text-ink-2">{t('rec.practiceLive')}</p>

  return (
    <div className="mt-2">
      {consent}
      {latest ? (
        <div className="rounded-xl bg-[#f5f5f7] px-3 py-2.5 text-[13px]">
          <p className="text-ink">{t('rec.practiceRecorded', { d: fmtClock(latest.durationSeconds) })}</p>
          {!rec.transcription.configured && <p className="text-[12.5px] text-ink-3">{t('rec.practiceNoProvider')}</p>}
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            {rec.transcription.configured && (
              <LinkButton
                disabled={busy}
                onClick={() =>
                  void (async () => {
                    setError('')
                    try {
                      const text = await rec.transcribe(latest.id)
                      setUsed((u) => [...u, latest.id])
                      onAnswer({ recordingId: latest.id, seconds: latest.durationSeconds, text })
                    } catch (e) {
                      setError(errorText(e, t))
                    }
                  })()
                }
              >
                {busy ? t('rec.tst.processing') : latest.transcriptionStatus === 'failed' ? t('rec.retry') : t('rec.transcribe')}
              </LinkButton>
            )}
            <LinkButton
              onClick={() => {
                setUsed((u) => [...u, latest.id])
                onAnswer({ recordingId: latest.id, seconds: latest.durationSeconds, text: null })
              }}
            >
              {t('rec.practiceTypeIt')}
            </LinkButton>
            <LinkButton onClick={() => void rec.download(latest.id).catch((e) => setError(errorText(e, t)))}>{t('rec.download')}</LinkButton>
            <LinkButton className="text-[#d70015]" onClick={() => void rec.deleteRecording(latest.id, { transcript: false })}>
              {t('rec.delete')}
            </LinkButton>
          </div>
        </div>
      ) : (
        <LinkButton disabled={!rec.support.supported || rec.live.status !== 'idle'} onClick={() => request({ interviewId, purpose: 'practice', questionId })}>
          {t('rec.practiceRecord')}
        </LinkButton>
      )}
      <RecorderErrorNote code={startError} onRetry={retry} />
      {error && <p className="mt-1 text-[12.5px] text-[#a2524b]">{error}</p>}
    </div>
  )
}
