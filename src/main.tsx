import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { I18nProvider } from './i18n/I18nProvider.tsx'
import { MarketProvider } from './market/MarketProvider.tsx'
import { CalendarProvider } from './calendar/CalendarProvider.tsx'
import { CareerProvider } from './career/CareerProvider.tsx'
import { InterviewProvider } from './interview/InterviewProvider.tsx'
import './index.css'
import { startCloud } from './cloud/sync'

// With cloud sync on, bring this device up to date before the app reads its data.
await startCloud()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <MarketProvider>
        <CalendarProvider>
          <CareerProvider>
            <InterviewProvider>
              <App />
            </InterviewProvider>
          </CareerProvider>
        </CalendarProvider>
      </MarketProvider>
    </I18nProvider>
  </StrictMode>,
)
