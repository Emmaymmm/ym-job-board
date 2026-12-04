import type { ResumeVersion } from './resumes'

/**
 * Base résumés to offer for an application: same language, this direction's first,
 * then the rest. A résumé filed under another direction (imports go to the first
 * one) is still usable, so the studio never says there is none when one exists.
 */
export function basesFor(resumes: ResumeVersion[], trackId: string | undefined, language: string): ResumeVersion[] {
  const all = resumes.filter((r) => r.kind === 'base' && !r.archived && r.language === language)
  const rank = (r: ResumeVersion) => (r.trackId === trackId ? 0 : 1)
  return all.sort((a, b) => rank(a) - rank(b) || Math.max(b.updatedAt, b.forgeUpdatedAt ?? 0) - Math.max(a.updatedAt, a.forgeUpdatedAt ?? 0))
}
