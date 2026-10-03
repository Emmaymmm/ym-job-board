// Loaded by the mock ATS pages: the same PageAssistant the content script uses,
// in the page's own document. Also counts submissions so tests can prove none happen.
import { PageAssistant } from '../src/core/assistant'

declare global {
  interface Window {
    __ymPage?: PageAssistant
    __ymSubmits: number
  }
}

window.__ymSubmits = 0
document.addEventListener('submit', (e) => {
  window.__ymSubmits++
  e.preventDefault()
}, true)
for (const proto of [HTMLFormElement.prototype]) {
  const orig = proto.submit
  proto.submit = function () {
    window.__ymSubmits++
    void orig
  }
  const origReq = proto.requestSubmit
  proto.requestSubmit = function () {
    window.__ymSubmits++
    void origReq
  }
}
// Clicks on any submit control are counted too.
document.addEventListener('click', (e) => {
  const t = e.target as HTMLElement
  if (t.closest('button[type="submit"], input[type="submit"]')) window.__ymSubmits++
}, true)

const pa = new PageAssistant(document)
pa.scan()
pa.observe()
window.__ymPage = pa
