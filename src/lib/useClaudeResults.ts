// Applies the scheduled run's tailoring answers (CLAUDE_RESULTS_KEY, synced down from the data
// repository) to applications waiting for them: one tailored copy per language, made from that
// language's base the request named. The base is never changed. The app never writes the key.
import { useEffect, useState } from 'react'
import { useCareer } from '../career/context'
import { CLAUDE_RESULTS_KEY, parseClaudeResults, type ClaudeResult } from './autoApply'
import { countryOf } from './countries'
import { physicalKey, readKey } from './storage'
import { applyQuick, makeTailoredCopy } from './tailor'
import type { ResumeVersion } from './resumes'
import type { TailorResult } from './schemas'
import { emptyStudio } from './studio'
import type { Job, JobInput } from '../types/job'

function useClaudeResultsKey(): ClaudeResult[] {
  const [results, setResults] = useState(() => parseClaudeResults(readKey(CLAUDE_RESULTS_KEY)))
  useEffect(() => {
    const on = (e: StorageEvent) => e.key === physicalKey(CLAUDE_RESULTS_KEY) && setResults(parseClaudeResults(readKey(CLAUDE_RESULTS_KEY)))
    window.addEventListener('storage', on)
    return () => window.removeEventListener('storage', on)
  }, [])
  return results
}

export function useClaudeResults(jobs: Job[], updateJobWith: (id: string, fn: (j: Job) => Partial<JobInput>) => void) {
  const results = useClaudeResultsKey()
  const { library, setLibrary } = useCareer()

  useEffect(() => {
    for (const job of jobs) {
      const a = job.autoApply
      if (a?.state !== 'tailoring' || a.tailorBy !== 'claude' || !a.request) continue
      const mine = results.filter((r) => r.jobId === job.id && r.requestedAt === a.requestedAt && a.request!.langs.includes(r.language))
      // Wait until every requested language has its answer.
      if (!a.request.langs.every((l) => mine.some((r) => r.language === l))) continue
      const made: ResumeVersion[] = []
      const missing: string[] = []
      for (const r of mine) {
        const base = library.resumes.find((x) => x.id === (r.baseResumeId || a.request!.bases[r.language]) && x.kind === 'base')
        if (!base) {
          missing.push(r.language)
          continue
        }
        const version = library.resumes.filter((x) => x.kind === 'tailored' && x.applicationId === job.id && x.language === r.language).length + 1
        const copy = makeTailoredCopy(base, { company: job.company, role: job.role, country: countryOf(job), applicationId: job.id, opportunityId: job.opportunityId ?? '', market: job.market, version })
        made.push({ ...copy, sections: applyQuick(copy.sections, toCopyIds(base, copy, r.result as TailorResult)) })
      }
      if (made.length) setLibrary((l) => ({ ...l, resumes: [...l.resumes, ...made] }))
      updateJobWith(job.id, (j) => {
        const s = j.studio ?? emptyStudio()
        return {
          studio: {
            ...s,
            autoTailor: false,
            autoTailoredAt: Date.now(),
            ...(a.request!.trackId && !s.trackId ? { trackId: a.request!.trackId } : {}),
            tailoredIds: { ...s.tailoredIds, ...Object.fromEntries(made.map((m) => [m.language, m.id])) },
            checklist: { ...s.checklist, resume_tailored: made.length > 0 },
          },
          autoApply: { ...j.autoApply!, state: 'review', note: missing.length ? `Base résumé not found: ${missing.join(', ')}` : '', updatedAt: Date.now() },
        }
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results, jobs])
}

/** The run answers with the base's ids; a tailored copy has its own (units keep originId, entries keep their order). */
function toCopyIds(base: ResumeVersion, copy: ResumeVersion, r: TailorResult): TailorResult {
  const units = new Map<string, string>()
  const all = (x: ResumeVersion) => [x.sections.summary, ...(['experience', 'projects', 'education'] as const).flatMap((k) => x.sections[k].flatMap((e) => e.units)), ...x.sections.skills]
  for (const u of all(copy)) if (u.originId) units.set(u.originId, u.id)
  const entry = (k: 'experience' | 'projects') => (id: string) => copy.sections[k][base.sections[k].findIndex((e) => e.id === id)]?.id ?? id
  return {
    ...r,
    experienceOrder: r.experienceOrder.map(entry('experience')),
    projectOrder: r.projectOrder.map(entry('projects')),
    rewrites: r.rewrites.map((w) => ({ ...w, unitId: units.get(w.unitId) ?? w.unitId })),
  }
}
