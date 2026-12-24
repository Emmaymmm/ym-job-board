// Applies what Claude's scheduled run found in the user's job emails (see mailUpdates.ts for the rules),
// and gives the dashboard what it needs to show: entries waiting for the user, and recent changes
// that can be undone or removed.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePersistentState } from '../hooks/usePersistentState'
import { useI18n } from '../i18n/context'
import { physicalKey, readKey } from './storage'
import {
  CLAUDE_MAIL_KEY,
  MAIL_DONE_KEY,
  jobFromMail,
  mailPatch,
  nextStepFor,
  parseMailDone,
  parseMailUpdates,
  todayLocal,
  undoPatch,
  type MailDone,
  type MailUpdate,
} from './mailUpdates'
import type { Job, JobInput } from '../types/job'

const norm = (s: string) => s.toLowerCase().replace(/[\s()（）\-–—_,，.·|/]+/g, '')
/** An application already on the board for the same company and role (so a "new" entry never duplicates one). */
const sameJob = (jobs: Job[], u: MailUpdate) => jobs.find((j) => norm(j.company) === norm(u.company) && norm(j.role) === norm(u.role))

const RECENT_MS = 14 * 24 * 3600 * 1000

export interface MailRow {
  update: MailUpdate
  done?: MailDone
  job?: Job
}

export function useMailUpdates(
  jobs: Job[],
  addJob: (input: JobInput) => string,
  updateJobWith: (id: string, fn: (j: Job) => Partial<JobInput>) => void,
  deleteJob: (id: string) => void,
) {
  const { lang } = useI18n()
  const [entries, setEntries] = useState(() => parseMailUpdates(readKey(CLAUDE_MAIL_KEY)))
  const [done, setDone] = usePersistentState(MAIL_DONE_KEY, parseMailDone)
  // Ids handled in this session, before `done` has re-rendered (an effect can run twice).
  const handled = useRef(new Set<string>())

  useEffect(() => {
    const on = (e: StorageEvent) => e.key === physicalKey(CLAUDE_MAIL_KEY) && setEntries(parseMailUpdates(readKey(CLAUDE_MAIL_KEY)))
    window.addEventListener('storage', on)
    return () => window.removeEventListener('storage', on)
  }, [])

  const record = useCallback((id: string, d: MailDone) => {
    handled.current.add(id)
    setDone((prev) => ({ ...prev, [id]: d }))
  }, [setDone])

  /** Applies an entry to a job and records what it changed (for undo). */
  const applyTo = useCallback(
    (u: MailUpdate, job: Job, action: 'applied' | 'linked') => {
      const step = nextStepFor(u, lang, todayLocal())
      const patch = mailPatch(job, u, step)
      if (Object.keys(patch).length) updateJobWith(job.id, (j) => mailPatch(j, u, step))
      record(u.id, {
        action,
        at: Date.now(),
        jobId: job.id,
        ...(patch.status ? { prevStatus: job.status } : {}),
        ...(patch.appliedDate ? { prevAppliedDate: job.appliedDate } : {}),
        ...(patch.nextAction ? { setNextAction: patch.nextAction } : {}),
      })
    },
    [lang, record, updateJobWith],
  )

  const addFrom = useCallback(
    (u: MailUpdate) => {
      const id = addJob(jobFromMail(u, nextStepFor(u, lang, todayLocal())))
      record(u.id, { action: 'added', at: Date.now(), jobId: id })
    },
    [addJob, lang, record],
  )

  // Sure and new entries are used once, on their own. Unsure ones wait for the user.
  useEffect(() => {
    for (const u of entries) {
      if (done[u.id] || handled.current.has(u.id)) continue
      if (u.match === 'sure') {
        const job = jobs.find((j) => j.id === u.jobId)
        if (job) applyTo(u, job, 'applied')
      } else if (u.match === 'new') {
        const existing = sameJob(jobs, u)
        if (existing) applyTo(u, existing, 'applied')
        else addFrom(u)
      }
    }
  }, [entries, done, jobs, applyTo, addFrom])

  const byId = useMemo(() => new Map(entries.map((u) => [u.id, u])), [entries])

  /** Waiting for the user: unsure entries, and sure ones whose application is gone. */
  const pending: MailRow[] = useMemo(
    () => entries.filter((u) => !done[u.id] && (u.match === 'unsure' || (u.match === 'sure' && !jobs.some((j) => j.id === u.jobId)))).map((update) => ({ update })),
    [entries, done, jobs],
  )

  /** What the emails changed lately (and still can be undone or removed). */
  const recent: MailRow[] = useMemo(() => {
    const now = Date.now()
    return Object.entries(done)
      .filter(([id, d]) => byId.has(id) && now - d.at < RECENT_MS && (d.action === 'added' || ((d.action === 'applied' || d.action === 'linked') && (d.prevStatus || d.prevAppliedDate !== undefined || d.setNextAction))))
      .map(([id, d]) => ({ update: byId.get(id)!, done: d, job: jobs.find((j) => j.id === d.jobId) }))
      .filter((r) => r.job)
      .sort((a, b) => (b.update.mailDate || '').localeCompare(a.update.mailDate || ''))
  }, [done, byId, jobs])

  const link = useCallback(
    (entryId: string, jobId: string) => {
      const u = byId.get(entryId)
      const job = jobs.find((j) => j.id === jobId)
      if (u && job) applyTo(u, job, 'linked')
    },
    [byId, jobs, applyTo],
  )
  const add = useCallback((entryId: string) => {
    const u = byId.get(entryId)
    if (u) addFrom(u)
  }, [byId, addFrom])
  const ignore = useCallback((entryId: string) => record(entryId, { action: 'ignored', at: Date.now(), jobId: '' }), [record])
  /** Undo a status change, or remove an application the email added. The entry is never used again. */
  const undo = useCallback(
    (entryId: string) => {
      const u = byId.get(entryId)
      const d = done[entryId]
      if (!u || !d) return
      if (d.action === 'added') deleteJob(d.jobId)
      else updateJobWith(d.jobId, (j) => undoPatch(j, u, d))
      record(entryId, { action: 'undone', at: Date.now(), jobId: d.jobId })
    },
    [byId, done, deleteJob, updateJobWith, record],
  )

  return { pending, recent, link, add, ignore, undo }
}
