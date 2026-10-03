// Formatting confirmed values for a field's expected format. When a format is
// unclear the value is offered for review, never silently reshaped.
import type { FieldOption, RawField } from './types'

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const norm = (s: string) => s.toLowerCase().replace(/[\s.,;:'"()\-_/]+/g, ' ').trim()

/** Exact option for a value: same label or value (case/punctuation-insensitive), or a clear yes/no. */
export function matchOption(options: FieldOption[], v: string): FieldOption | undefined {
  const n = norm(v)
  const exact = options.find((o) => norm(o.label) === n || norm(o.value) === n)
  if (exact) return exact
  const yes = /^(yes|y|是|需要|愿意)\b/i.test(v.trim())
  const no = /^(no|n|否|不需要|不愿意)\b/i.test(v.trim())
  if (yes !== no) return options.find((o) => (yes ? /^(yes|是)/i : /^(no|否)/i).test(o.label.trim()))
  return undefined
}

const pad = (n: string) => n.padStart(2, '0')

/** v is "YYYY", "YYYY-MM" or "YYYY-MM-DD" (as confirmed in the profile). */
export function formatDate(v: string, f: RawField): { value: string; exact: boolean; note: string } | null {
  const m = /^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?$/.exec(v.trim())
  if (!m) return null
  const [, y, mo, d] = m
  const month = mo ? pad(mo) : ''
  const noDay = 'Day not in your profile — set to the 1st; check it.'

  if (f.datePart === 'year') return f.options.length ? opt(f.options, [y]) : { value: y, exact: true, note: '' }
  if (f.datePart === 'month') {
    if (!month) return null
    return f.options.length ? opt(f.options, [month, String(Number(month)), MONTHS[Number(month) - 1], MONTHS[Number(month) - 1].slice(0, 3)]) : { value: month, exact: true, note: '' }
  }
  if (f.kind === 'month') return month ? { value: `${y}-${month}`, exact: true, note: '' } : null
  if (f.kind === 'date') return month ? { value: `${y}-${month}-${d ? pad(d) : '01'}`, exact: !!d, note: d ? '' : noDay } : null
  switch (f.dateFormat) {
    case 'YYYY':
      return { value: y, exact: true, note: '' }
    case 'MM/YYYY':
    case 'MM-YYYY':
      return month ? { value: `${month}${f.dateFormat[2]}${y}`, exact: true, note: '' } : null
    case 'YYYY-MM':
    case 'YYYY/MM':
      return month ? { value: `${y}${f.dateFormat[4]}${month}`, exact: true, note: '' } : null
    case 'MM/DD/YYYY':
      return month ? { value: `${month}/${d ? pad(d) : '01'}/${y}`, exact: !!d, note: d ? '' : noDay } : null
    case 'DD/MM/YYYY':
      return month ? { value: `${d ? pad(d) : '01'}/${month}/${y}`, exact: !!d, note: d ? '' : noDay } : null
    case 'YYYY-MM-DD':
      return month ? { value: `${y}-${month}-${d ? pad(d) : '01'}`, exact: !!d, note: d ? '' : noDay } : null
  }
  // No stated format: offer the profile value for review (day/month are never swapped silently).
  return { value: v, exact: false, note: 'The field does not say which date format it wants — check before inserting.' }
}

function opt(options: FieldOption[], candidates: string[]) {
  const hit = options.find((o) => candidates.some((c) => norm(o.label) === norm(c) || norm(o.value) === norm(c)))
  return hit ? { value: hit.value, exact: true, note: '' } : null
}

/** Phone as the field expects it: local part when the form asks for the code separately. */
export function formatPhone(code: string, number: string, f: RawField, formHasCode: boolean): { value: string; exact: boolean; note: string } | null {
  const local = number.trim()
  if (!local) return null
  if (formHasCode) return { value: local, exact: true, note: '' }
  const full = [code.trim(), local].filter(Boolean).join(' ')
  if (f.maxLength && full.length > f.maxLength) return { value: local, exact: false, note: 'The field is short — only the local number is suggested.' }
  return { value: full, exact: true, note: '' }
}
