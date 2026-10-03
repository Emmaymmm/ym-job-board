import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useI18n } from '../../i18n/context'
import { betaStatus, currentPage, enableTracking, saveInvite, storedInvite, track, verifyInvite } from '../../lib/beta'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { FeedbackButton } from './FeedbackButton'

type GateState = 'checking' | 'open' | 'locked' | 'beta'

/**
 * Closed beta entry. Without a server, or when the server has no invite codes, the app
 * renders exactly as before. Otherwise testers enter their code once per browser.
 */
export function BetaGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<GateState>('checking')

  useEffect(() => {
    let live = true
    void (async () => {
      const status = await betaStatus()
      if (!status?.invite) return live && setState('open')
      const code = storedInvite()
      // A stored code is re-checked so a revoked one asks again; a network blip doesn't lock anyone out.
      const ok = code !== '' && (await verifyInvite(code)) !== 'invalid'
      if (live) setState(ok ? 'beta' : 'locked')
    })()
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    if (state !== 'beta') return
    enableTracking()
    track('app_open', { page: currentPage() })
    let last = currentPage()
    const onHash = () => {
      const page = currentPage()
      if (page !== last) track('page_view', { page })
      last = page
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [state])

  if (state === 'checking') return null
  if (state === 'locked') return <InviteScreen onUnlock={() => setState('beta')} />
  return (
    <>
      {children}
      {state === 'beta' && <FeedbackButton />}
    </>
  )
}

function InviteScreen({ onUnlock }: { onUnlock: () => void }) {
  const { t, lang, setLang } = useI18n()
  const [code, setCode] = useState(storedInvite)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const value = code.trim().toLowerCase()
    if (!value) return
    setBusy(true)
    setError('')
    const result = await verifyInvite(value)
    setBusy(false)
    if (result === 'ok') {
      saveInvite(value)
      onUnlock()
    } else {
      setError(t(result === 'invalid' ? 'beta.invalid' : 'beta.unreachable'))
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <form onSubmit={submit} className="flex w-full max-w-[400px] flex-col gap-5 rounded-[28px] bg-white px-6 py-7 shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_8px_30px_rgba(0,0,0,0.06)]">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-medium text-ink-3">{t('beta.badge')}</span>
          <button type="button" onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')} className="rounded-full px-2.5 py-1 text-[13px] text-ink-2 hover:bg-black/[0.05]">
            {lang === 'zh' ? 'EN' : '中'}
          </button>
        </div>
        <div className="flex flex-col gap-2">
          <h1 className="text-[24px] font-semibold tracking-tight text-ink">YM Job Board</h1>
          <p className="text-[14px] leading-relaxed text-ink-2">{t('beta.intro')}</p>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-ink">{t('beta.code')}</span>
          <input
            id="beta-invite"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoFocus
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            className="rounded-xl bg-black/[0.05] px-3.5 py-2.5 text-[15px] text-ink focus:bg-white focus:shadow-[0_0_0_3px_rgba(0,113,227,0.18)] focus:outline-none"
          />
        </label>
        {error && (
          <p className="flex gap-2 text-[13px] text-[#a2524b]">
            <Icon name="warning" className="mt-0.5 size-4 shrink-0" />
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" loading={busy} disabled={!code.trim()} className="h-10">
          {t('beta.enter')}
        </Button>
        <p className="text-[12px] leading-relaxed text-ink-3">{t('beta.privacy')}</p>
      </form>
    </main>
  )
}
