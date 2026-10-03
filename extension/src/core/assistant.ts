// The page side of the Application Assistant: scan, classify, insert approved
// values, and remember what the user changed. It never submits, never clicks
// buttons or links, and never removes or hides page content.
import type { AutofillProfile } from '../../../src/shared/autofill'
import { detectAdapter, type ATSAdapter } from './adapters'
import { classify, toView } from './classify'
import { chooseInput, findSubmit, setNativeValue } from './dom'
import { scanControls } from './scan'
import type { AssistContext, FieldState, FieldView, PageSnapshot, RawField } from './types'

interface FieldMemory {
  state: FieldState
  /** What the assistant inserted — to tell the user's own edits apart. */
  inserted: string
}

const MIN_FORM_FIELDS = 2

export class PageAssistant {
  private doc: Document
  private adapter: ATSAdapter
  private fields: RawField[] = []
  private memory = new Map<string, FieldMemory>()
  private profile: AutofillProfile | null = null
  private ctx: AssistContext = { applicationId: '', language: 'en', market: 'my' }
  private observer: MutationObserver | null = null
  private timer = 0
  private listeners = new Set<() => void>()
  private lastSignature = ''
  private snapshot: PageSnapshot | null = null

  constructor(doc: Document) {
    this.doc = doc
    this.adapter = detectAdapter(doc, new URL(doc.location.href))
  }

  configure(profile: AutofillProfile | null, ctx: Partial<AssistContext>) {
    this.profile = profile
    this.ctx = { ...this.ctx, ...ctx }
    return this.scan()
  }

  onChange(fn: () => void) {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  private value(f: RawField): string {
    if (f.kind === 'radio' || f.kind === 'checkbox') return f.group.filter((g) => g.checked).map((g) => g.value).join('\n')
    if (f.kind === 'file') return (f.el as HTMLInputElement).files?.length ? (f.el as HTMLInputElement).files![0].name : ''
    return (f.el as HTMLInputElement).value ?? ''
  }

  scan(): PageSnapshot {
    const url = new URL(this.doc.location.href)
    this.adapter = detectAdapter(this.doc, url)
    const root = this.adapter.formRoot(this.doc) ?? this.doc.body
    this.fields = scanControls(root, this.adapter.hooks)
    const fillable = this.fields.filter((f) => f.kind !== 'combobox')
    const hasForm = fillable.length >= MIN_FORM_FIELDS
    const formHasPhoneCode = this.fields.some((f) => /country (phone )?code|phone code|dial|countryphonecode|区号/i.test(`${f.label} ${f.hint}`))
    const views: FieldView[] = this.fields.map((f) => {
      const c = classify(f, this.profile, this.ctx, this.adapter.id, formHasPhoneCode)
      const mem = this.memory.get(f.id)
      const current = this.value(f)
      let state: FieldState = c.suggestion ? 'suggested' : c.confidence === 'needs_input' ? 'needs_input' : 'detected'
      if (mem) {
        state = mem.state
        // A value that no longer matches what was inserted was changed by the user.
        if (mem.state === 'inserted' && current !== mem.inserted) {
          state = 'edited'
          this.memory.set(f.id, { ...mem, state })
        }
      }
      return { ...toView(f, c), state }
    })
    this.snapshot = {
      url: url.href,
      adapter: this.adapter.id,
      hasForm,
      job: this.adapter.extractJobContext(this.doc, url),
      fields: hasForm ? views : [],
      step: this.adapter.stepLabel?.(this.doc) ?? '',
      submitPresent: !!findSubmit(root),
      scannedAt: Date.now(),
    }
    this.lastSignature = this.signature()
    return this.snapshot
  }

  current() {
    return this.snapshot ?? this.scan()
  }

  private find(id: string) {
    return this.fields.find((f) => f.id === id)
  }

  /** Insert a value into one field (the user asked for it). Returns false if the field is gone or refused. */
  insert(id: string, value: string): boolean {
    const f = this.find(id)
    if (!f || f.kind === 'file' || f.kind === 'combobox') return false
    const el = f.el
    if (f.kind === 'radio') {
      const target = f.group.find((g) => g.value === value)
      if (!target) return false
      chooseInput(target, true)
    } else if (f.kind === 'checkbox') {
      const wanted = new Set(value.split('\n').filter(Boolean))
      for (const g of f.group) chooseInput(g, wanted.has(g.value))
    } else if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
      setNativeValue(el, value)
    } else return false
    this.memory.set(id, { state: 'inserted', inserted: this.value(f) })
    this.watchEdits(f)
    return true
  }

  /**
   * Fill only "Confirmed" fields that are still empty and untouched. Never
   * review, needs-input, manual, optional, open-ended or file fields.
   */
  fillConfirmed(): number {
    const snap = this.scan()
    let n = 0
    for (const v of snap.fields) {
      if (v.confidence !== 'confirmed' || !v.suggestion || v.state !== 'suggested') continue
      const f = this.find(v.id)
      if (!f || this.value(f).trim()) continue
      if (this.insert(v.id, v.suggestion.value)) n++
    }
    this.scan()
    return n
  }

  skip(id: string) {
    this.memory.set(id, { state: 'skipped', inserted: '' })
  }

  /** "Reset Suggestion": forget the user's edit for this field (the next insert is explicit). */
  reset(id: string) {
    this.memory.delete(id)
  }

  reveal(id: string) {
    const f = this.find(id)
    if (!f) return
    f.el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const prev = f.el.style.outline
    f.el.style.outline = '2px solid #0071e3'
    setTimeout(() => (f.el.style.outline = prev), 1600)
  }

  /** Only trusted (real user) input marks a field "Edited by You". */
  private watchEdits(f: RawField) {
    const targets: HTMLElement[] = f.group.length ? f.group : [f.el]
    for (const t of targets) {
      if ((t as HTMLElement & { __ymWatched?: boolean }).__ymWatched) continue
      ;(t as HTMLElement & { __ymWatched?: boolean }).__ymWatched = true
      const mark = (e: Event) => {
        if (!e.isTrusted) return
        const mem = this.memory.get(f.id)
        if (mem && mem.state === 'inserted') {
          this.memory.set(f.id, { ...mem, state: 'edited' })
          this.emit()
        }
      }
      t.addEventListener('input', mark)
      t.addEventListener('change', mark)
    }
  }

  private signature() {
    return this.fields.map((f) => f.id).join(',') + '|' + (this.adapter.stepLabel?.(this.doc) ?? '')
  }

  private emit() {
    for (const fn of this.listeners) fn()
  }

  /** Rescan when the form changes (multi-step pages); debounced, and only if the set of fields changed. */
  observe() {
    if (this.observer) return
    this.observer = new MutationObserver(() => {
      clearTimeout(this.timer)
      this.timer = window.setTimeout(() => {
        const before = this.lastSignature
        const root = this.adapter.formRoot(this.doc) ?? this.doc.body
        const ids = scanControls(root, this.adapter.hooks).map((f) => f.id).join(',') + '|' + (this.adapter.stepLabel?.(this.doc) ?? '')
        if (ids !== before) {
          this.scan()
          this.emit()
        }
      }, 700)
    })
    this.observer.observe(this.doc.body, { childList: true, subtree: true })
  }

  disconnect() {
    this.observer?.disconnect()
    this.observer = null
  }
}
