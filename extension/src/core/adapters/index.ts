import type { ScanHooks } from '../scan'
import type { AdapterId, JobContext } from '../types'
import { ashby } from './ashby'
import { generic } from './generic'
import { greenhouse } from './greenhouse'
import { lever } from './lever'
import { workday } from './workday'

/**
 * One adapter per ATS, isolated so a markup change on one site never breaks
 * another. Adapters only read the page; values go through the shared,
 * value-only setters, and the submit control is only ever located, never used.
 */
export interface ATSAdapter {
  id: AdapterId
  detect: (doc: Document, url: URL) => boolean
  extractJobContext: (doc: Document, url: URL) => JobContext
  /** The application form (or the page body for multi-step apps). */
  formRoot: (doc: Document) => ParentNode | null
  hooks: ScanHooks
  /** Workday-style multi-step: the current step's name. */
  stepLabel?: (doc: Document) => string
}

/** Specific adapters first; generic last. */
export const ADAPTERS: ATSAdapter[] = [greenhouse, lever, ashby, workday, generic]

export const detectAdapter = (doc: Document, url: URL) => ADAPTERS.find((a) => a.detect(doc, url)) ?? generic
