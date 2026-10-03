// Application Assistant core types. Everything here is serializable and DOM-free
// except RawField.el, which never leaves the page.
import type { Lang, Market } from '../../../src/shared/autofill'

export type AdapterId = 'greenhouse' | 'lever' | 'ashby' | 'workday' | 'generic'

export type FieldKind = 'text' | 'email' | 'tel' | 'url' | 'number' | 'textarea' | 'select' | 'radio' | 'checkbox' | 'date' | 'month' | 'file' | 'combobox'

export type FieldKey =
  | 'first_name'
  | 'last_name'
  | 'full_name'
  | 'preferred_name'
  | 'email'
  | 'phone'
  | 'phone_code'
  | 'city'
  | 'country'
  | 'location'
  | 'address'
  | 'linkedin'
  | 'website'
  | 'portfolio'
  | 'github'
  | 'school'
  | 'degree'
  | 'major'
  | 'gpa'
  | 'edu_start'
  | 'edu_end'
  | 'company'
  | 'title'
  | 'exp_start'
  | 'exp_end'
  | 'exp_description'
  | 'current_company'
  | 'current_title'
  | 'work_auth'
  | 'visa'
  | 'salary'
  | 'notice'
  | 'start_date'
  | 'relocation'
  | 'years_exp'
  | 'skills'
  | 'resume'
  | 'cover_letter'
  | 'open'
  | 'legal'
  | 'demographic'
  | 'unknown'

/**
 * confirmed   — from confirmed profile data; "Fill Confirmed" may insert it
 * review      — a reasonable suggestion; insert only after you look at it
 * needs_input — nothing confirmed to offer; you answer it
 * manual      — legal / attestation: Manual Confirmation Required
 * optional    — voluntary self-identification: never answered for you
 * open        — open-ended question: AI draft on request, never auto-inserted
 * file        — upload field (résumé / cover letter)
 */
export type Confidence = 'confirmed' | 'review' | 'needs_input' | 'manual' | 'optional' | 'open' | 'file'

export type FieldState = 'detected' | 'suggested' | 'inserted' | 'edited' | 'skipped' | 'needs_input'

export type SourceId = 'profile' | 'answer_library' | 'skills' | 'ai' | 'user'

export interface Suggestion {
  value: string
  /** What the user sees (e.g. the option label for a select). */
  display: string
  source: SourceId
  /** e.g. "Malaysia · Answer Library" */
  sourceDetail: string
  /** Where it came from, for correction proposals: "personal.email", "education.0.end", "answer:notice:my". */
  ref?: string
}

export interface FieldOption {
  value: string
  label: string
}

/** A form control (or radio/checkbox group) found on the page. */
export interface RawField {
  id: string
  el: HTMLElement
  /** For radio / checkbox groups, every input in the group. */
  group: HTMLInputElement[]
  kind: FieldKind
  label: string
  /** name, id, placeholder, aria-label, automation ids — extra matching signals. */
  hint: string
  section: 'education' | 'experience' | 'personal' | ''
  groupIndex: number
  options: FieldOption[]
  required: boolean
  maxLength: number | null
  /** Expected date format when detectable, e.g. "MM/YYYY". */
  dateFormat: string
  /** Workday-style split date: which part this input holds. */
  datePart: 'month' | 'year' | ''
  value: string
}

export interface FieldView {
  id: string
  kind: FieldKind
  label: string
  key: FieldKey
  confidence: Confidence
  required: boolean
  maxLength: number | null
  options: FieldOption[]
  /** Current page value (truncated; never logged). */
  value: string
  suggestion: Suggestion | null
  state: FieldState
  /** Why this confidence, e.g. "Saved answer is in Chinese". */
  note: string
  groupIndex: number
  section: string
  /** File inputs: a file is attached. */
  attached: boolean
}

export interface JobContext {
  ats: AdapterId
  title: string
  company: string
  location: string
  url: string
  jd: string
}

export interface PageSnapshot {
  url: string
  adapter: AdapterId
  /** No job application form found on this page. */
  hasForm: boolean
  job: JobContext
  fields: FieldView[]
  /** Workday-style multi-step forms: the current step's heading. */
  step: string
  /** A submit control exists (read only — never clicked). */
  submitPresent: boolean
  scannedAt: number
}

export interface AssistContext {
  applicationId: string
  language: Lang
  market: Market
}
