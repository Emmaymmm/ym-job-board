// Offscreen document (reason USER_MEDIA): the only place the extension records.
// It exists only while a recording runs, starts the microphone only when the
// panel's Start Recording asks for it, and reports state to the background worker.
// It never reads web pages and never logs audio.
import { MicRecorder, RecorderError } from '../../../src/shared/media/recorder'
import type { RecMessage, StartReply } from '../companion/state'

const send = (m: RecMessage) => void chrome.runtime.sendMessage(m).catch(() => {})

const recorder = new MicRecorder({
  onFinish: (r) => send({ ns: 'ym-rec', to: 'bg', type: 'finished', recordingId: r.recordingId, mimeType: r.mimeType, size: r.blob.size, durationSeconds: r.durationSeconds, startedAt: r.startedAt, stoppedAt: r.stoppedAt, reason: r.reason }),
  onFailure: (code, recordingId) => send({ ns: 'ym-rec', to: 'bg', type: 'failed', recordingId, code }),
})

recorder.subscribe((s) => send({ ns: 'ym-rec', to: 'bg', type: 'state', state: { status: s.status, recordingId: s.recordingId, activeMs: s.activeMs, resumedAt: s.resumedAt, startedAt: s.startedAt } }))

chrome.runtime.onMessage.addListener((m: RecMessage, _sender, reply) => {
  if (m?.ns !== 'ym-rec' || m.to !== 'offscreen') return
  if (m.type === 'start') {
    recorder
      .start({ recordingId: m.recordingId, meta: m.meta })
      .then(() => reply({ ok: true } satisfies StartReply))
      .catch((e) => reply({ ok: false, error: e instanceof RecorderError ? e.code : 'recorder_error' } satisfies StartReply))
    return true
  }
  if (m.type === 'pause') recorder.pause()
  if (m.type === 'resume') recorder.resume()
  if (m.type === 'stop') recorder.stop()
  reply(recorder.current)
})
