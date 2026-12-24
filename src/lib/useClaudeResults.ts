// Applies the scheduled run's tailoring answers (CLAUDE_RESULTS_KEY, synced down from the data
// repository) to applications waiting for them: one tailored copy per language, made from that
// language's base the request named. The base is never changed. The app never writes the key.
import { useEffect, useState } from 'react'
import { useCareer } from '../career/context'
import { CLAUDE_RESULTS_KEY, parseClaudeResults, positionIds, type ClaudeResult } from './autoApply'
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
        made.push({ ...copy, sections: applyQuick(copy.sections, toCopyIds(copy, r.result as TailorResult)) })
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

/** The run answers with position ids (see withPositionIds); the copy has the same layout. */
function toCopyIds(copy: ResumeVersion, r: TailorResult): TailorResult {
  const ids = positionIds(copy.sections)
  const id = (x: string) => ids.get(x) ?? x
  return { ...r, experienceOrder: r.experienceOrder.map(id), projectOrder: r.projectOrder.map(id), rewrites: r.rewrites.map((w) => ({ ...w, unitId: id(w.unitId) })), sectionMoves: r.sectionMoves?.map((m) => ({ ...m, entryId: id(m.entryId) })) }
}
