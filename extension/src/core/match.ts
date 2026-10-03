// Which Career Workspace application is this page? URL first, then company + role.
// Ambiguity is shown to the user; nothing is ever created without confirmation.
import type { AutofillApplication } from '../../../src/shared/autofill'
import type { JobContext } from './types'

/** Host + path without query, hash, trailing slash or the "/apply…" step. */
export function urlKey(u: string): string {
  try {
    const url = new URL(u)
    const path = url.pathname
      .replace(/\/(apply|application|applications|applyManually|autofillWithResume)(\/.*)?$/i, '')
      .replace(/\/+$/, '')
      .toLowerCase()
    return `${url.hostname.replace(/^www\./, '').toLowerCase()}${path}`
  } catch {
    return ''
  }
}

const norm = (s: string) => s.toLowerCase().replace(/\b(inc|ltd|llc|limited|corp|co|sdn bhd|bhd|pte)\b\.?/g, '').replace(/[^a-z0-9一-鿿]+/g, ' ').trim()
const tokens = (s: string) => new Set(norm(s).split(' ').filter(Boolean))
function overlap(a: string, b: string) {
  const ta = tokens(a)
  const tb = tokens(b)
  if (!ta.size || !tb.size) return 0
  let n = 0
  for (const t of ta) if (tb.has(t)) n++
  return n / Math.max(ta.size, tb.size)
}

export type MatchResult =
  | { kind: 'linked'; application: AutofillApplication; by: 'saved' | 'url' | 'company_role' }
  | { kind: 'ambiguous'; candidates: AutofillApplication[] }
  | { kind: 'none' }

export function matchApplication(apps: AutofillApplication[], job: JobContext, saved: Record<string, string>): MatchResult {
  const key = urlKey(job.url)
  const savedId = saved[key]
  const savedApp = savedId ? apps.find((a) => a.id === savedId) : undefined
  if (savedApp) return { kind: 'linked', application: savedApp, by: 'saved' }

  const byUrl = apps.filter((a) => [a.link, a.sourceUrl].some((u) => u && urlKey(u) === key))
  if (byUrl.length === 1) return { kind: 'linked', application: byUrl[0], by: 'url' }
  if (byUrl.length > 1) return { kind: 'ambiguous', candidates: byUrl }

  const company = norm(job.company)
  if (!company) return { kind: 'none' }
  const sameCompany = apps.filter((a) => {
    const c = norm(a.company)
    return c && (c === company || c.includes(company) || company.includes(c))
  })
  if (!sameCompany.length) return { kind: 'none' }
  const strong = job.title ? sameCompany.filter((a) => overlap(a.role, job.title) >= 0.6) : []
  if (strong.length === 1) return { kind: 'linked', application: strong[0], by: 'company_role' }
  // Same company but the role is unclear or several fit: ask.
  return { kind: 'ambiguous', candidates: strong.length ? strong : sameCompany }
}
