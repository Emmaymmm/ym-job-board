// Content script on job application pages. It reads the form and sets values
// the user approved in the side panel. It never submits and never clicks buttons.
import { PageAssistant } from '../core/assistant'

declare global {
  interface Window {
    __ymAssistant?: boolean
  }
}

if (!window.__ymAssistant) {
  window.__ymAssistant = true
  const pa = new PageAssistant(document)
  const report = () => {
    const s = pa.current()
    chrome.runtime.sendMessage({ ns: 'ym', type: 'frame', hasForm: s.hasForm, fields: s.fields.length }).catch(() => {})
  }
  pa.scan()
  report()
  pa.observe()
  pa.onChange(() => {
    report()
    chrome.runtime.sendMessage({ ns: 'ym', type: 'snapshot', snapshot: pa.current() }).catch(() => {})
  })
  chrome.runtime.onMessage.addListener((m, _sender, reply) => {
    if (m?.ns !== 'ym-page') return
    switch (m.type) {
      case 'ping':
        reply(true)
        break
      case 'configure':
        reply(pa.configure(m.profile, m.ctx))
        break
      case 'rescan':
        reply(pa.scan())
        break
      case 'insert':
        reply(pa.insert(m.id, m.value))
        break
      case 'fill':
        reply(pa.fillConfirmed())
        break
      case 'skip':
        pa.skip(m.id)
        reply(true)
        break
      case 'reset':
        pa.reset(m.id)
        reply(true)
        break
      case 'reveal':
        pa.reveal(m.id)
        reply(true)
        break
    }
  })
}
