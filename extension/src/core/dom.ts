// DOM helpers. The assistant only ever sets field values. It never clicks
// buttons or links, never submits forms and never removes page elements.
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()

export function isVisible(el: Element): boolean {
  const h = el as HTMLElement
  if (h.hidden || h.closest('[hidden],[aria-hidden="true"]')) return false
  const style = getComputedStyle(h)
  if (style.display === 'none' || style.visibility === 'hidden') return false
  return h.getClientRects().length > 0
}

/** The best human label for a control: <label for>, wrapping label, aria, legend, then nearby text. */
export function labelOf(el: HTMLElement): string {
  const doc = el.ownerDocument
  if (el.id) {
    const l = doc.querySelector(`label[for="${CSS.escape(el.id)}"]`)
    if (text(l)) return clean(text(l))
  }
  const wrap = el.closest('label')
  if (wrap && text(wrap)) return clean(text(wrap))
  const by = el.getAttribute('aria-labelledby')
  if (by) {
    const t = by.split(/\s+/).map((id) => text(doc.getElementById(id))).join(' ')
    if (t.trim()) return clean(t)
  }
  const aria = el.getAttribute('aria-label')
  if (aria?.trim()) return clean(aria)
  const legend = el.closest('fieldset')?.querySelector('legend')
  if (legend && (el as HTMLInputElement).type !== 'text' && text(legend)) return clean(text(legend))
  // Nearby text in the field's container (custom ATS markup).
  let node: Element | null = el.parentElement
  for (let i = 0; i < 4 && node; i++, node = node.parentElement) {
    const cand = node.querySelector('label, legend, [class*="label" i], [data-automation-id*="label" i], h3, h4')
    if (cand && !cand.contains(el) && text(cand) && text(cand).length < 300) return clean(text(cand))
  }
  return clean((el as HTMLInputElement).placeholder || (el as HTMLInputElement).name || '')
}

/** Drop the required-asterisk and trailing colon. */
const clean = (s: string) => s.replace(/\s*[*✱]\s*$/, '').replace(/[:：]\s*$/, '').replace(/\s*[*✱]\s*$/, '').trim()

export function hintOf(el: HTMLElement): string {
  const i = el as HTMLInputElement
  return [i.name, i.id, i.placeholder, el.getAttribute('aria-label'), el.getAttribute('data-automation-id'), el.getAttribute('autocomplete'), el.getAttribute('data-qa')].filter(Boolean).join(' ')
}

/** Set a value the way frameworks (React, Vue, Angular) notice: native setter + input/change/blur. */
export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
  el.dispatchEvent(new FocusEvent('blur'))
}

/**
 * Choose a radio button or tick a checkbox. The only "click" the assistant
 * performs, and it refuses anything that is not a radio/checkbox input.
 */
export function chooseInput(el: HTMLInputElement, checked: boolean) {
  if (!(el instanceof HTMLInputElement) || (el.type !== 'radio' && el.type !== 'checkbox')) throw new Error('refused: not a radio/checkbox')
  if (el.checked !== checked) el.click()
}

/** Read-only: find the page's submit control to understand page state. Never clicked. */
export function findSubmit(root: ParentNode): Element | null {
  return root.querySelector('button[type="submit"], input[type="submit"], [data-automation-id="bottom-navigation-next-button"], button[data-qa*="submit" i]')
}

export const textOf = text
