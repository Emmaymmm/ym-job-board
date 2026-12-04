import { render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { CalendarProvider } from '../calendar/CalendarProvider'
import { CareerProvider } from '../career/CareerProvider'
import { I18nProvider } from '../i18n/I18nProvider'
import { InterviewProvider } from '../interview/InterviewProvider'
import { MarketProvider } from '../market/MarketProvider'
import { STAGES } from '../lib/stages'
import { jobInput } from '../test/fixtures'
import type { Job } from '../types/job'
import { Board } from './Board'

function Providers({ children }: { children: ReactNode }) {
  return (
    <I18nProvider>
      <MarketProvider>
        <CalendarProvider>
          <CareerProvider>
            <InterviewProvider>{children}</InterviewProvider>
          </CareerProvider>
        </CalendarProvider>
      </MarketProvider>
    </I18nProvider>
  )
}

const job = (id: string, overrides: Partial<Job>): Job => ({ ...jobInput(overrides), id, createdAt: 1, updatedAt: 1 })

describe('Board', () => {
  it('renders one column per stage with each job in its column', () => {
    const jobs = [
      job('1', { company: 'Alpha', status: 'wishlist' }),
      job('2', { company: 'Beta', status: 'interviewing' }),
      job('3', { company: 'Gamma', status: 'interviewing' }),
    ]
    render(<Board jobs={jobs} onAdd={vi.fn()} onOpen={vi.fn()} onMove={vi.fn()} />, { wrapper: Providers })

    for (const stage of STAGES) expect(screen.getByRole('region', { name: stage.label.en })).toBeInTheDocument()

    const interviewing = screen.getByRole('region', { name: 'Interviewing' })
    expect(within(interviewing).getByText('Beta')).toBeInTheDocument()
    expect(within(interviewing).getByText('Gamma')).toBeInTheDocument()
    expect(within(interviewing).queryByText('Alpha')).not.toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'To Apply' })).getByText('Alpha')).toBeInTheDocument()
  })
})
