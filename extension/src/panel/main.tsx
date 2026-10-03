import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { httpAi } from './ai'
import { chromeStore } from './chromeStore'
import { chromeTransport } from './chromeTransport'
import { chromeRecorder, tabHasForm, watchActiveTab } from '../companion/chromeCompanion'
import { PanelRoot } from '../companion/PanelRoot'
import { chromeCompanionStore } from '../companion/state'
import './panel.css'

let appUrl = 'http://localhost:5173'
void chromeStore.get().then((s) => (appUrl = s.settings.appUrl))
chromeStore.subscribe((s) => (appUrl = s.settings.appUrl))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PanelRoot transport={chromeTransport()} store={chromeStore} ai={httpAi(() => appUrl)} companion={chromeCompanionStore} rec={chromeRecorder} watchTab={watchActiveTab} hasForm={tabHasForm} />
  </StrictMode>,
)
