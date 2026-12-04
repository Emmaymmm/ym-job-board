import { describe, expect, it } from 'vitest'
import { MARKET_KEY, STORAGE_KEY, loadJobs, parseJobs, readKey, saveJobs, toJob, writeKey } from './storage'

describe('readKey / writeKey', () => {
  it('round-trips JSON values', () => {
    writeKey('k', { a: [1, 2] })
    expect(readKey('k')).toEqual({ a: [1, 2] })
  })

  it('returns undefined for missing keys and malformed JSON', () => {
    expect(readKey('missing')).toBeUndefined()
    localStorage.setItem('broken', '{not json')
    expect(readKey('broken')).toBeUndefined()
  })
})

describe('toJob', () => {
  it('drops records without an id or with an unknown stage', () => {
    expect(toJob(null)).toBeNull()
    expect(toJob({ status: 'applied' })).toBeNull()
    expect(toJob({ id: 'a', status: 'ghosted' })).toBeNull()
  })

  it('fills missing fields with safe defaults', () => {
    const job = toJob({ id: 'a', status: 'applied', company: 'Acme', createdAt: 1, updatedAt: 2 })
    expect(job).toMatchObject({
      id: 'a',
      status: 'applied',
      company: 'Acme',
      role: '',
      notes: '',
      analysis: null,
      createdAt: 1,
      updatedAt: 2,
    })
  })

  it('assigns legacy jobs without a market to the active market', () => {
    writeKey(MARKET_KEY, { activeMarket: 'cn' })
    expect(toJob({ id: 'a', status: 'wishlist' })?.market).toBe('cn')
    expect(toJob({ id: 'b', status: 'wishlist', market: 'my' })?.market).toBe('my')
  })

  it('keeps only well-formed optional dates', () => {
    const job = toJob({ id: 'a', status: 'applied', followUpDate: '2026-10-10', offerDeadline: 'next week', nextAction: '  ' })
    expect(job?.followUpDate).toBe('2026-10-10')
    expect(job).not.toHaveProperty('offerDeadline')
    expect(job).not.toHaveProperty('nextAction')
  })
})

describe('parseJobs', () => {
  it('returns [] for non-arrays and filters invalid entries', () => {
    expect(parseJobs(undefined)).toEqual([])
    expect(parseJobs({})).toEqual([])
    expect(parseJobs([{ id: 'a', status: 'offer' }, { id: 'b' }, 'junk']).map((j) => j.id)).toEqual(['a'])
  })
})

describe('saveJobs / loadJobs', () => {
  it('persists jobs under the board key', () => {
    const [job] = parseJobs([{ id: 'a', status: 'interviewing', company: 'Acme', market: 'my', createdAt: 1, updatedAt: 1 }])
    saveJobs([job])
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toHaveLength(1)
    expect(loadJobs()).toEqual([job])
  })
})
