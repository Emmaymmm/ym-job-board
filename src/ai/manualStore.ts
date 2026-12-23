// Queue of AI tasks waiting for the user to run them in ChatGPT / Claude (member mode).
// lib/api.ts adds one per AI call; the ManualAiDialog shows the first and resolves it.
import { CodedError } from '../lib/errors'

export interface ManualRequest {
  id: string
  path: string
  prompt: string
  web: 'search' | 'fetch' | null
  /** Parses and validates the pasted reply; throws a CodedError when it doesn't fit. */
  accept: (text: string) => unknown
  resolve: (value: unknown) => void
  reject: (error: unknown) => void
}

let queue: ManualRequest[] = []
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((fn) => fn())

export const getQueue = () => queue
export function subscribeQueue(fn: () => void) {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}

export function requestManual(r: Omit<ManualRequest, 'id' | 'resolve' | 'reject'>): Promise<unknown> {
  return new Promise((resolve, reject) => {
    queue = [...queue, { ...r, id: crypto.randomUUID(), resolve, reject }]
    emit()
  })
}

/** Validates the pasted text; on success the waiting call continues with it. */
export function submitManual(id: string, text: string) {
  const r = queue.find((x) => x.id === id)
  if (!r) return
  const value = r.accept(text)
  queue = queue.filter((x) => x.id !== id)
  emit()
  r.resolve(value)
}

export function cancelManual(id: string) {
  const r = queue.find((x) => x.id === id)
  if (!r) return
  queue = queue.filter((x) => x.id !== id)
  emit()
  r.reject(new CodedError('cancelled'))
}
