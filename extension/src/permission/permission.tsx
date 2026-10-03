// Extension page opened in a tab only when the side panel cannot show Chrome's
// microphone prompt. It asks once, then releases the microphone immediately —
// nothing is recorded here.
import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { companionT } from '../companion/i18n'
import '../panel/panel.css'

const t = companionT(navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en')

export function Grant() {
  const [state, setState] = useState<'idle' | 'ok' | 'denied'>('idle')
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-3 p-6 text-ink">
      <h1 className="text-[18px] font-semibold">{t('perm.title')}</h1>
      <p className="text-[14px] leading-relaxed text-ink-2">{t('perm.body')}</p>
      {state === 'ok' ? (
        <p role="status" className="text-[14px] text-ink">{t('perm.ok')}</p>
      ) : (
        <button
          type="button"
          className="h-10 self-start rounded-full bg-ink px-4 text-[14px] font-medium text-white"
          onClick={async () => {
            try {
              const s = await navigator.mediaDevices.getUserMedia({ audio: true })
              s.getTracks().forEach((x) => x.stop())
              setState('ok')
            } catch {
              setState('denied')
            }
          }}
        >
          {t('perm.allow')}
        </button>
      )}
      {state === 'denied' && <p role="alert" className="text-[14px] text-[#a2524b]">{t('perm.denied')}</p>}
    </main>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Grant />
  </StrictMode>,
)
