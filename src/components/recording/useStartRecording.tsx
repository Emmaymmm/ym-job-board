import { useCallback, useState } from 'react'
import { useRecording, type StartInput } from '../../recording/context'
import { RecorderError } from '../../shared/media/recorder'
import { RecordingConsent } from './RecordingConsent'

/**
 * Start Recording from a click: the one-time disclosure first, then the browser's
 * microphone prompt (asked only now), with readable errors and no phantom state.
 */
export function useStartRecording() {
  const rec = useRecording()
  const [pending, setPending] = useState<StartInput | null>(null)
  const [error, setError] = useState('')
  const [last, setLast] = useState<StartInput | null>(null)

  const go = useCallback(
    async (x: StartInput) => {
      setError('')
      setLast(x)
      try {
        await rec.start(x)
      } catch (e) {
        setError(e instanceof RecorderError ? e.code : 'recorder_error')
      }
    },
    [rec],
  )

  const request = useCallback(
    (x: StartInput) => {
      if (!rec.settings.consentAt) setPending(x)
      else void go(x)
    },
    [rec.settings.consentAt, go],
  )

  const consent = pending ? (
    <RecordingConsent
      onCancel={() => setPending(null)}
      onContinue={() => {
        rec.setSettings((s) => ({ ...s, consentAt: Date.now() }))
        const x = pending
        setPending(null)
        void go(x)
      }}
    />
  ) : null

  return { request, consent, error, clearError: () => setError(''), retry: () => last && void go(last) }
}

/** Recorder errors in plain words. Permission problems get Try Again and how to allow it. */
