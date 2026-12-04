import type { JobInput } from '../types/job'

export function jobInput(overrides: Partial<JobInput> = {}): JobInput {
  return {
    company: 'Acme',
    role: 'Product Designer',
    location: 'Remote',
    salary: '',
    link: '',
    status: 'wishlist',
    appliedDate: '',
    notes: '',
    jd: '',
    source: '',
    analysis: null,
    market: 'my',
    ...overrides,
  }
}
