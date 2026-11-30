import { useCallback } from 'react'
import { parseJobs, STORAGE_KEY } from '../lib/storage'
import { todayISO } from '../lib/format'
import { inferCountry, regionOf } from '../lib/countries'
import type { Job, JobInput, StageId } from '../types/job'
import { usePersistentState } from './usePersistentState'

/** Job list state, persisted to localStorage and synced across tabs. */
export function useJobs() {
  const [jobs, setJobs] = usePersistentState(STORAGE_KEY, parseJobs)

  /** Returns the new jobs' ids. */
  const addJobs = useCallback(
    (inputs: JobInput[]) => {
      const now = Date.now()
      const created = inputs.map((input) => {
        // Every new job records its country (from its location when not given) and the region that follows from it.
        const country = input.country ?? inferCountry(input.location)
        return { ...input, country, market: regionOf(country, input.market), id: crypto.randomUUID(), createdAt: now, updatedAt: now }
      })
      setJobs((prev) => [...created, ...prev])
      return created.map((j) => j.id)
    },
    [setJobs],
  )

  const addJob = useCallback((input: JobInput) => addJobs([input])[0], [addJobs])

  const updateJob = useCallback(
    (id: string, patch: Partial<JobInput>) => {
      setJobs((prev) => prev.map((j) => (j.id === id ? { ...j, ...patch, updatedAt: Date.now() } : j)))
    },
    [setJobs],
  )

  /** Patch computed from the latest job — safe for several updates in a row. */
  const updateJobWith = useCallback(
    (id: string, fn: (job: Job) => Partial<JobInput>) => {
      setJobs((prev) => prev.map((j) => (j.id === id ? { ...j, ...fn(j), updatedAt: Date.now() } : j)))
    },
    [setJobs],
  )

  const deleteJob = useCallback((id: string) => setJobs((prev) => prev.filter((j) => j.id !== id)), [setJobs])

  /** Move a job to another stage; it lands at the top of the new column. */
  const moveJob = useCallback(
    (id: string, status: StageId) => {
      setJobs((prev) => {
        const job = prev.find((j) => j.id === id)
        if (!job || job.status === status) return prev
        const appliedDate = job.appliedDate || (status === 'wishlist' || status === 'preparing' ? '' : todayISO())
        return [{ ...job, status, appliedDate, updatedAt: Date.now() }, ...prev.filter((j) => j.id !== id)]
      })
    },
    [setJobs],
  )

  return { jobs, addJob, addJobs, updateJob, updateJobWith, deleteJob, moveJob }
}
