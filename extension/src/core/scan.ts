import { hintOf, isVisible, labelOf, textOf } from './dom'
import type { FieldKind, FieldOption, RawField } from './types'

export interface ScanHooks {
  /** Section of a control: from adapter markup (ids, automation ids, fieldsets). */
  section?: (el: HTMLElement) => RawField['section']
  /** Index of a repeated section (education #2…). */
  groupIndex?: (el: HTMLElement) => number | null
  label?: (el: HTMLElement) => string | null
}

const SKIP_TYPES = new Set(['hidden', 'submit', 'button', 'reset', 'image', 'password', 'search'])

function kindOf(el: HTMLElement): FieldKind | null {
  if (el instanceof HTMLTextAreaElement) return 'textarea'
  if (el instanceof HTMLSelectElement) return 'select'
  if (el instanceof HTMLInputElement) {
    const t = (el.type || 'text').toLowerCase()
    if (SKIP_TYPES.has(t)) return null
    // Never touch credentials, even when mislabelled as text.
    if (/password|passcode|one-time-code|otp|cc-|card/i.test(el.autocomplete || '') || /password|passwd|cvv|card ?number/i.test(`${el.name} ${el.id}`)) return null
    if (t === 'email' || t === 'tel' || t === 'url' || t === 'number' || t === 'date' || t === 'month' || t === 'file' || t === 'radio' || t === 'checkbox') return t
    return 'text'
  }
  // ATS custom dropdowns (Workday, Ashby…): shown, but chosen by the user.
  if (el.getAttribute('aria-haspopup') === 'listbox' || el.getAttribute('role') === 'combobox') return 'combobox'
  return null
}

const DATE_FMT = /\b(mm\/dd\/yyyy|dd\/mm\/yyyy|yyyy-mm-dd|mm\/yyyy|yyyy\/mm|mm-yyyy|yyyy-mm|yyyy|mm)\b/i

function sectionFromText(el: HTMLElement): RawField['section'] {
  const s = `${hintOf(el)} ${textOf(el.closest('fieldset, section, [class*="section" i], [data-automation-id$="Section"]')?.querySelector('legend, h2, h3, h4'))}`.toLowerCase()
  if (/educat|school|学历|教育/.test(s)) return 'education'
  if (/experience|employ|work history|工作经历|实习/.test(s)) return 'experience'
  return ''
}

const sig = (parts: string[]) => parts.join('|').toLowerCase().replace(/\s+/g, ' ').slice(0, 200)

/** Find visible form controls under `root`. Radio and checkbox groups become one field each. */
export function scanControls(root: ParentNode, hooks: ScanHooks = {}): RawField[] {
  const out: RawField[] = []
  const seenGroups = new Set<string>()
  const occurrences = new Map<string, number>()
  const nodes = root.querySelectorAll<HTMLElement>('input, textarea, select, [aria-haspopup="listbox"], [role="combobox"]')
  for (const el of nodes) {
    const kind = kindOf(el)
    if (!kind) continue
    // File inputs are often visually hidden behind a styled button; keep them.
    if (kind !== 'file' && !isVisible(el)) continue
    if ((el as HTMLInputElement).disabled || el.closest('[aria-disabled="true"]')) continue
    if (el.tagName !== 'INPUT' && el.tagName !== 'SELECT' && el.tagName !== 'TEXTAREA' && el.closest('select')) continue

    let group: HTMLInputElement[] = []
    let options: FieldOption[] = []
    const rawLabel = hooks.label?.(el) ?? ''
    let label = rawLabel ? rawLabel.replace(/\s*[*✱]\s*$/, '').trim() : labelOf(el)
    if ((kind === 'radio' || kind === 'checkbox') && el instanceof HTMLInputElement) {
      const name = el.name
      const key = name || el.id
      if (seenGroups.has(key)) continue
      seenGroups.add(key)
      group = name ? [...(el.form ?? el.ownerDocument).querySelectorAll<HTMLInputElement>(`input[type="${kind}"][name="${CSS.escape(name)}"]`)] : [el]
      options = group.map((g) => ({ value: g.value, label: textOf(g.closest('label')) || labelOf(g) }))
      // The question is the group's legend / container label, not one option's label.
      if (group.length > 1 || kind === 'radio') {
        const fs = el.closest('fieldset')?.querySelector('legend')
        const container = el.closest('[role="radiogroup"], [role="group"], .field, [class*="question" i], [class*="field" i]')
        const q = textOf(fs) || container?.getAttribute('aria-label') || textOf(container?.querySelector('label:not(:has(input)), [class*="label" i]:not(:has(input))'))
        if (q) label = q.replace(/\s*\*\s*$/, '')
      }
    } else if (el instanceof HTMLSelectElement) {
      options = [...el.options].filter((o) => o.value !== '' || o.text.trim()).map((o) => ({ value: o.value, label: o.text.trim() }))
    }

    const input = el as HTMLInputElement
    const hint = hintOf(el)
    const placeholder = input.placeholder || ''
    const section = hooks.section?.(el) || sectionFromText(el)
    const base = sig([section, input.name || el.id || label])
    const occ = occurrences.get(base) ?? 0
    occurrences.set(base, occ + 1)
    const groupIndex = hooks.groupIndex?.(el) ?? (section ? occ : 0)
    const value = kind === 'radio' || kind === 'checkbox' ? group.filter((g) => g.checked).map((g) => g.value).join(', ') : kind === 'combobox' ? textOf(el) : kind === 'file' ? (input.files?.length ? input.files[0].name : '') : (input.value ?? '')
    const fmt = DATE_FMT.exec(placeholder)?.[1] ?? (kind === 'date' ? 'YYYY-MM-DD' : kind === 'month' ? 'YYYY-MM' : '')
    out.push({
      id: '',
      el,
      group,
      kind,
      label,
      hint,
      section,
      groupIndex,
      options,
      required: input.required || el.getAttribute('aria-required') === 'true' || /[*✱]\s*$/.test(rawLabel) || /\*\s*$/.test(textOf(el.ownerDocument.querySelector(`label[for="${CSS.escape(el.id || '-')}"]`))),
      maxLength: input.maxLength > 0 ? input.maxLength : null,
      dateFormat: fmt.toUpperCase(),
      datePart: /month/i.test(hint) && !/year/i.test(hint) ? 'month' : /year/i.test(hint) && !/month/i.test(hint) ? 'year' : '',
      value,
    })
    // Stable identity across rescans (frameworks re-render nodes): section, name/label, repeat index.
    out[out.length - 1].id = `k:${sig([section, String(groupIndex), input.name || el.id || '', label, kind, String(occ)])}`
  }
  return out
}
