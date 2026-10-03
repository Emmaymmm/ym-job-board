import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { I18nProvider } from './i18n/I18nProvider.tsx'
import { BetaGate } from './components/beta/BetaGate.tsx'
import { MarketProvider } from './market/MarketProvider.tsx'
import { CalendarProvider } from './calendar/CalendarProvider.tsx'
import { CareerProvider } from './career/CareerProvider.tsx'
import { InterviewProvider } from './interview/InterviewProvider.tsx'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <BetaGate>
        <MarketProvider>
          <CalendarProvider>
            <CareerProvider>
              <InterviewProvider>
                <App />
              </InterviewProvider>
            </CareerProvider>
          </CalendarProvider>
        </MarketProvider>
      </BetaGate>
    </I18nProvider>
  </StrictMode>,
)
