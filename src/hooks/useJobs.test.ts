import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { STORAGE_KEY, readKey } from '../lib/storage'
import { jobInput } from '../test/fixtures'
import type { Job } from '../types/job'
import { useJobs } from './useJobs'

const stored = () => readKey(STORAGE_KEY) as Job[]

describe('useJobs', () => {
  it('adds jobs to the top of the list and persists them', () => {
    const { result } = renderHook(() => useJobs())
    act(() => {
      result.current.addJob(jobInput({ company: 'First' }))
    })
    act(() => {
      result.current.addJob(jobInput({ company: 'Second' }))
    })
    expect(result.current.jobs.map((j) => j.company)).toEqual(['Second', 'First'])
    expect(stored().map((j) => j.company)).toEqual(['Second', 'First'])
  })

  it('loads previously saved jobs on mount', () => {
    const first = renderHook(() => useJobs())
    act(() => {
      first.result.current.addJob(jobInput({ company: 'Saved' }))
    })
    first.unmount()

    const { result } = renderHook(() => useJobs())
    expect(result.current.jobs.map((j) => j.company)).toEqual(['Saved'])
  })

  it('moves a job to another stage, to the top of the new column', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 9, 3, 12))
    const { result } = renderHook(() => useJobs())
    let id = ''
    act(() => {
      id = result.current.addJob(jobInput({ company: 'Mover' }))
      result.current.addJob(jobInput({ company: 'Other', status: 'applied', appliedDate: '2026-09-01' }))
    })

    act(() => result.current.moveJob(id, 'applied'))

    const [moved, other] = result.current.jobs
    expect(moved).toMatchObject({ id, status: 'applied', appliedDate: '2026-10-03' })
    expect(other.company).toBe('Other')
    expect(stored()[0]).toMatchObject({ id, status: 'applied' })
  })

  it('keeps an existing applied date and leaves wishlist moves undated', () => {
    const { result } = renderHook(() => useJobs())
    let applied = ''
    let wish = ''
    act(() => {
      applied = result.current.addJob(jobInput({ status: 'applied', appliedDate: '2026-09-01' }))
      wish = result.current.addJob(jobInput({ status: 'wishlist' }))
    })

    act(() => {
      result.current.moveJob(applied, 'interviewing')
      result.current.moveJob(wish, 'preparing')
    })

    const byId = Object.fromEntries(result.current.jobs.map((j) => [j.id, j]))
    expect(byId[applied]).toMatchObject({ status: 'interviewing', appliedDate: '2026-09-01' })
    expect(byId[wish]).toMatchObject({ status: 'preparing', appliedDate: '' })
  })

  it('ignores moves to the same stage or of unknown jobs', () => {
    const { result } = renderHook(() => useJobs())
    act(() => {
      result.current.addJob(jobInput())
    })
    const before = result.current.jobs
    act(() => {
      result.current.moveJob(before[0].id, 'wishlist')
      result.current.moveJob('nope', 'offer')
    })
    expect(result.current.jobs).toBe(before)
  })

  it('updates and deletes jobs', () => {
    const { result } = renderHook(() => useJobs())
    let id = ''
    act(() => {
      id = result.current.addJob(jobInput({ notes: '' }))
    })
    act(() => result.current.updateJob(id, { notes: 'Ping recruiter' }))
    expect(stored()[0].notes).toBe('Ping recruiter')

    act(() => result.current.deleteJob(id))
    expect(result.current.jobs).toEqual([])
    expect(stored()).toEqual([])
  })

  it('picks up changes written by another tab', () => {
    const { result } = renderHook(() => useJobs())
    const job = { ...jobInput({ company: 'From other tab' }), id: 'x', createdAt: 1, updatedAt: 1 }
    act(() => {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([job]))
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }))
    })
    expect(result.current.jobs.map((j) => j.company)).toEqual(['From other tab'])
  })
})
