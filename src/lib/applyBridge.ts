// What Claude, working in the browser on the user's computer, uses to work through the
// apply queue: window.ymApply in the open app. It lists only applications the user confirmed,
// hands over their tailored résumés, and records what happened. It never submits anything;
// submitting happens on the job site, and only for confirmed applications.
import { useEffect, useRef } from 'react'
import { langsOf, studioResumeId } from './studio'
import { buildDocx, exportFileName, resumeHtml } from './resumeExport'
import type { ResumeLibrary } from './resumes'
import type { ApplyState } from './autoApply'
import type { Job, JobInput } from '../types/job'
import { todayISO } from './format'

export interface ApplyTask {
  jobId: string
  company: string
  role: string
  link: string
  site: string
  submitBy: 'claude' | 'you'
  confirmedAt: number
  resumes: { id: string; language: string; fileBase: string }[]
}

interface Deps {
  jobs: Job[]
  library: ResumeLibrary
  updateJobWith: (id: string, fn: (job: Job) => Partial<JobInput>) => void
}

const toBase64 = async (b: Blob) => {
  const bytes = new Uint8Array(await b.arrayBuffer())
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

export function useApplyBridge(deps: Deps) {
  const ref = useRef(deps)
  useEffect(() => {
    ref.current = deps
  })
  useEffect(() => {
    const resumesOf = (j: Job) => {
      const { library } = ref.current
      const s = j.studio
      const ids = s ? langsOf(s.language).map((l) => s.tailoredIds[l]).filter((x): x is string => !!x) : []
      const list = (ids.length ? ids : [studioResumeId(s)]).map((id) => library.resumes.find((r) => r.id === id)).filter((r) => !!r)
      return list.map((r) => ({ r, track: library.tracks.find((t) => t.id === r.trackId)?.name ?? '' }))
    }
    const find = (jobId: string) => ref.current.jobs.find((j) => j.id === jobId && j.autoApply?.state === 'confirmed')
    const api = {
      /** Confirmed applications, oldest confirmation first. */
      queue: (): ApplyTask[] =>
        ref.current.jobs
          .filter((j) => j.autoApply?.state === 'confirmed')
          .sort((a, b) => a.autoApply!.confirmedAt - b.autoApply!.confirmedAt)
          .map((j) => ({
            jobId: j.id,
            company: j.company,
            role: j.role,
            link: j.link,
            site: j.autoApply!.site,
            submitBy: j.autoApply!.submitBy,
            confirmedAt: j.autoApply!.confirmedAt,
            resumes: resumesOf(j).map(({ r, track }) => ({ id: r.id, language: r.language, fileBase: exportFileName(r, track, 'x', false, j.role).replace(/\.x$/, '') })),
          })),
      /** Print-ready HTML of a confirmed application's résumé (links stay links), to save as PDF. */
      resumeHtml: (jobId: string, resumeId: string) => {
        const j = find(jobId)
        const hit = j && resumesOf(j).find(({ r }) => r.id === resumeId)
        return hit ? resumeHtml(hit.r) : null
      },
      /** The résumé as a Word file, base64, for sites that take .docx. */
      resumeDocx: async (jobId: string, resumeId: string) => {
        const j = find(jobId)
        const hit = j && resumesOf(j).find(({ r }) => r.id === resumeId)
        return hit ? { name: exportFileName(hit.r, hit.track, 'docx', false, j!.role), base64: await toBase64(await buildDocx(hit.r)) } : null
      },
      /** Record the outcome: submitted, or needs_you (filled in and waiting for the user, or stuck) with a note. */
      mark: (jobId: string, state: Extract<ApplyState, 'submitted' | 'needs_you'>, note = '') => {
        if (!find(jobId) || (state !== 'submitted' && state !== 'needs_you')) return false
        ref.current.updateJobWith(jobId, (j) => ({
          ...(state === 'submitted' ? { status: 'applied' as const, appliedDate: j.appliedDate || todayISO() } : {}),
          autoApply: { ...j.autoApply!, state, note, ...(state === 'submitted' ? { submittedAt: Date.now() } : {}), updatedAt: Date.now() },
        }))
        return true
      },
    }
    ;(window as unknown as { ymApply?: typeof api }).ymApply = api
    return () => {
      delete (window as unknown as { ymApply?: typeof api }).ymApply
    }
  }, [])
}
