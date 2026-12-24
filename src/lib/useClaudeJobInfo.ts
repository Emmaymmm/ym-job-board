// Applies what Claude's scheduled run found for an application (CLAUDE_JOB_INFO_KEY, synced down
// from the data repository, file data/claude-job-info.json): the JD from the company's own page
// when the application has none, and a fit analysis when there is none or only the keyword one.
// Never overwrites a JD the user saved or an analysis Claude already wrote. The app never writes the key.
import { useEffect, useState } from 'react'
import { physicalKey, readKey } from './storage'
import { emptyStudio, parseJdAnalysis, type JdAnalysis } from './studio'
import type { Job, JobInput } from '../types/job'

export const CLAUDE_JOB_INFO_KEY = 'ym-job-board:claude-job-info'

export interface ClaudeJobInfo {
  jobId: string
  /** Full JD text from the posting; empty when only the analysis is new. */
  jd: string
  jdSource: string
  analysis: JdAnalysis | null
  /** When the run wrote this entry (ms). */
  at: number
}

export function parseClaudeJobInfo(raw: unknown): ClaudeJobInfo[] {
  const list = raw && typeof raw === 'object' && Array.isArray((raw as { entries?: unknown }).entries) ? (raw as { entries: unknown[] }).entries : []
  return list.flatMap((e) => {
    if (!e || typeof e !== 'object') return []
    const r = e as Record<string, unknown>
    if (typeof r.jobId !== 'string' || !r.jobId) return []
    const analysis = r.analysis ? parseJdAnalysis({ engine: 'ai', ...(r.analysis as object) }) : null
    return [{ jobId: r.jobId, jd: typeof r.jd === 'string' ? r.jd : '', jdSource: typeof r.jdSource === 'string' ? r.jdSource : '', analysis, at: Number(r.at) || 0 }]
  })
}

/** What an entry would change on a job; empty when nothing (already applied, or the user's own data wins). */
export function jobInfoPatch(job: Job, info: ClaudeJobInfo): Partial<JobInput> {
  const patch: Partial<JobInput> = {}
  // A JD only for an application that has none of its own (a linked opportunity keeps its own JD).
  if (info.jd.trim() && !job.jd.trim() && !job.opportunityId) patch.jd = info.jd
  const current = job.studio?.jdAnalysis
  if (info.analysis && (!current || (current.engine === 'demo' && current.analyzedAt < info.at)))
    patch.studio = { ...(job.studio ?? emptyStudio()), jdAnalysis: { ...info.analysis, engine: 'ai', analyzedAt: info.at || Date.now() } }
  return patch
}

export function useClaudeJobInfo(jobs: Job[], updateJobWith: (id: string, fn: (j: Job) => Partial<JobInput>) => void) {
  const [entries, setEntries] = useState(() => parseClaudeJobInfo(readKey(CLAUDE_JOB_INFO_KEY)))
  useEffect(() => {
    const on = (e: StorageEvent) => e.key === physicalKey(CLAUDE_JOB_INFO_KEY) && setEntries(parseClaudeJobInfo(readKey(CLAUDE_JOB_INFO_KEY)))
    window.addEventListener('storage', on)
    return () => window.removeEventListener('storage', on)
  }, [])

  useEffect(() => {
    for (const info of entries) {
      const job = jobs.find((j) => j.id === info.jobId)
      if (!job || !Object.keys(jobInfoPatch(job, info)).length) continue
      // Worked out again on the latest job, so a change made meanwhile is kept.
      updateJobWith(job.id, (j) => jobInfoPatch(j, info))
    }
  }, [entries, jobs, updateJobWith])
}
