import { EXTENSION_VERSION } from '../../../src/shared/autofill'
import { chromeStore } from '../panel/chromeStore'
import { startBridge, type MediaSource } from './bridge'

/** Recording media comes from the background worker over a port, in base64 chunks (runtime messages carry JSON only). */
const media: MediaSource = {
  fetch: (recordingId) =>
    new Promise<Blob>((resolve, reject) => {
      const port = chrome.runtime.connect({ name: 'ym-media' })
      const parts: Uint8Array<ArrayBuffer>[] = []
      port.onMessage.addListener((msg: { error?: string; data?: string; last?: boolean; mimeType?: string }) => {
        if (msg.error) {
          port.disconnect()
          return reject(new Error(msg.error))
        }
        const bin = atob(msg.data ?? '')
        const bytes = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
        parts.push(bytes)
        if (msg.last) {
          port.disconnect()
          resolve(new Blob(parts, { type: msg.mimeType ?? '' }))
        }
      })
      port.onDisconnect.addListener(() => reject(new Error('disconnected')))
      port.postMessage({ recordingId })
    }),
  delivered: (recordingIds) => void chrome.runtime.sendMessage({ ns: 'ym-rec', to: 'bg', type: 'delivered', recordingIds }).catch(() => {}),
}

startBridge(window, chromeStore, EXTENSION_VERSION, media)
