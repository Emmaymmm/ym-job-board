import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { httpAi } from './ai'
import { chromeStore } from './chromeStore'
import { chromeTransport } from './chromeTransport'
import { httpCopilot } from './copilotApi'
import { Panel } from './Panel'
import './panel.css'

let appUrl = 'http://localhost:5173'
void chromeStore.get().then((s) => (appUrl = s.settings.appUrl))
chromeStore.subscribe((s) => (appUrl = s.settings.appUrl))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Panel transport={chromeTransport()} store={chromeStore} ai={httpAi(() => appUrl)} copilot={httpCopilot(() => appUrl)} />
  </StrictMode>,
)
