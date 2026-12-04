import { useState, useSyncExternalStore } from 'react'
import { useI18n } from '../i18n/context'
import { AI_KEY_STORAGE, browserAiKey, DEEPSEEK_KEY_STORAGE, MANUAL_AI_STORAGE, manualAiSetting, searchKeys, TAVILY_KEY_STORAGE } from '../lib/api'
import { connectCloud, disconnectCloud, getStatus, lastError, READ_ONLY, readConfig, subscribeStatus, syncNow } from '../cloud/sync'
import { Button } from './ui/Button'
import { Icon } from './ui/Icon'
import { Group } from './ui/Sheet'

const field = 'min-w-0 flex-1 rounded-lg bg-black/[0.05] px-2.5 py-2 text-[13px] text-ink placeholder:text-ink-3 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0071e3]/25'

/** Settings → Cloud Sync (a private GitHub repository) and the AI key used on the hosted site. */
export function CloudSection() {
  const { t, locale } = useI18n()
  const status = useSyncExternalStore(subscribeStatus, getStatus)
  const config = readConfig()
  const [repo, setRepo] = useState('')
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const connect = async () => {
    setBusy(true)
    setMessage('')
    try {
      const result = await connectCloud({ repo, token })
      const err = lastError()
      if (err) setMessage(t('cloud.failed', { error: err }))
      else if (result === 'downloaded') {
        setMessage(t('cloud.downloaded'))
        setTimeout(() => location.reload(), 900)
      } else setMessage(t('cloud.uploaded'))
      setToken('')
    } catch (e) {
      setMessage(t('cloud.failed', { error: e instanceof Error ? e.message : String(e) }))
    } finally {
      setBusy(false)
    }
  }

  const when = (ms: number) => (ms ? new Date(ms).toLocaleString(locale) : t('cloud.never'))
  const statusLine =
    status.phase === 'off'
      ? ''
      : status.phase === 'syncing'
        ? t('cloud.syncing')
        : status.phase === 'error'
          ? `${t(status.auth ? 'cloud.errorAuth' : 'cloud.error', { error: status.message })}`
          : t('cloud.ok', { when: when(status.lastSync) })

  return (
    <>
      <Group title={t('cloud.title')} footer={READ_ONLY ? t('cloud.previewNote') : t('cloud.footer')}>
        {config ? (
          <div className="flex flex-col gap-2 px-4 py-3">
            <p className="flex items-center gap-2 text-[13.5px] text-ink">
              <Icon name={status.phase === 'error' ? 'warning' : 'check'} className={status.phase === 'error' ? 'size-4 text-[#a2524b]' : 'size-4 text-[#1d8a4e]'} />
              <span className="min-w-0 flex-1 truncate">{t('cloud.connected', { repo: config.repo })}</span>
            </p>
            {statusLine && <p className={status.phase === 'error' ? 'text-[12.5px] text-[#a2524b]' : 'text-[12.5px] text-ink-3'}>{statusLine}</p>}
            <div className="flex flex-wrap gap-2">
              <Button icon="download" onClick={() => void syncNow()} disabled={status.phase === 'syncing'}>
                {t('cloud.syncNow')}
              </Button>
              <Button
                onClick={() => {
                  if (confirm(t('cloud.disconnectConfirm'))) disconnectCloud()
                }}
              >
                {t('cloud.disconnect')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2 px-4 py-3">
            <p className="text-[13px] leading-relaxed text-ink-2">{t('cloud.intro')}</p>
            <ol className="list-decimal pl-5 text-[12.5px] leading-relaxed text-ink-2">
              <li>
                {t('cloud.step1')}{' '}
                <a className="text-[#0071e3] hover:underline" href="https://github.com/new" target="_blank" rel="noreferrer">
                  github.com/new
                </a>
              </li>
              <li>
                {t('cloud.step2')}{' '}
                <a className="text-[#0071e3] hover:underline" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">
                  {t('cloud.step2Link')}
                </a>
              </li>
              <li>{t('cloud.step3')}</li>
            </ol>
            <input className={field} value={repo} onChange={(e) => setRepo(e.target.value)} placeholder={t('cloud.repoPh')} autoCapitalize="off" spellCheck={false} />
            <input className={field} type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder={t('cloud.tokenPh')} autoComplete="off" />
            <div>
              <Button variant="primary" loading={busy} disabled={!repo.trim() || !token.trim() || busy} onClick={() => void connect()}>
                {t('cloud.connect')}
              </Button>
            </div>
          </div>
        )}
        {message && <p className="px-4 pb-3 text-[12.5px] text-ink-2">{message}</p>}
      </Group>
      <AiKeyGroup />
      <SearchKeysGroup />
    </>
  )
}

function AiKeyGroup() {
  const { t } = useI18n()
  const [saved, setSaved] = useState(() => browserAiKey())
  const [value, setValue] = useState('')
  const save = (key: string) => {
    try {
      if (key) localStorage.setItem(AI_KEY_STORAGE, key)
      else localStorage.removeItem(AI_KEY_STORAGE)
    } catch {
      // unavailable
    }
    setSaved(key)
    setValue('')
    // AI mode is checked when pages open; reload so every page uses the new key.
    location.reload()
  }
  return (
    <Group title={t('aikey.title')} footer={t('aikey.footer')}>
      <div className="flex flex-col gap-2 px-4 py-3">
        {saved ? (
          <div className="flex items-center gap-3">
            <span className="min-w-0 flex-1 truncate text-[13.5px] text-ink">{t('aikey.saved', { tail: saved.slice(-4) })}</span>
            <Button onClick={() => save('')}>{t('aikey.remove')}</Button>
          </div>
        ) : (
          <>
          <ManualToggle />
          <div className="flex gap-2">
            <input className={field} type="password" value={value} onChange={(e) => setValue(e.target.value)} placeholder="sk-ant-…" autoComplete="off" />
            <Button variant="primary" disabled={!value.trim()} onClick={() => save(value.trim())}>
              {t('aikey.save')}
            </Button>
          </div>
          </>
        )}
      </div>
    </Group>
  )
}

/**
 * Keys for job search with the user's own accounts: DeepSeek reads and sorts the results,
 * Tavily searches the web. Saved only in this browser.
 */
function SearchKeysGroup() {
  const { t } = useI18n()
  const [keys, setKeys] = useState(searchKeys)
  const row = (storage: string, which: 'deepseek' | 'tavily', label: string, placeholder: string) => (
    <KeyRow
      label={label}
      saved={keys[which]}
      placeholder={placeholder}
      onSave={(v) => {
        try {
          if (v) localStorage.setItem(storage, v)
          else localStorage.removeItem(storage)
        } catch {
          // unavailable
        }
        setKeys(searchKeys())
      }}
    />
  )
  return (
    <Group title={t('skeys.title')} footer={t('skeys.footer')}>
      <div className="flex flex-col gap-3 px-4 py-3">
        {row(DEEPSEEK_KEY_STORAGE, 'deepseek', 'DeepSeek', 'sk-…')}
        {row(TAVILY_KEY_STORAGE, 'tavily', 'Tavily', 'tvly-…')}
        <p className="text-[12px] text-ink-3">{keys.deepseek && keys.tavily ? t('skeys.ready') : t('skeys.needBoth')}</p>
      </div>
    </Group>
  )
}

function KeyRow({ label, saved, placeholder, onSave }: { label: string; saved: string; placeholder: string; onSave: (v: string) => void }) {
  const { t } = useI18n()
  const [value, setValue] = useState('')
  return (
    <div className="flex items-center gap-2">
      <span className="w-20 shrink-0 text-[13px] font-medium text-ink">{label}</span>
      {saved ? (
        <>
          <span className="min-w-0 flex-1 truncate text-[13px] text-ink-2">{t('aikey.saved', { tail: saved.slice(-4) })}</span>
          <Button onClick={() => onSave('')}>{t('aikey.remove')}</Button>
        </>
      ) : (
        <>
          <input className={field} type="password" value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} autoComplete="off" />
          <Button
            variant="primary"
            disabled={!value.trim()}
            onClick={() => {
              onSave(value.trim())
              setValue('')
            }}
          >
            {t('aikey.save')}
          </Button>
        </>
      )}
    </div>
  )
}

/** Without a key: run AI tasks in the user's own ChatGPT / Claude (copy and paste), or demo rules. */
function ManualToggle() {
  const { t } = useI18n()
  const [manual] = useState(manualAiSetting)
  const choose = (on: boolean) => {
    try {
      localStorage.setItem(MANUAL_AI_STORAGE, on ? '1' : '0')
    } catch {
      // unavailable
    }
    // AI mode is checked when pages open.
    location.reload()
  }
  const option = (on: boolean, label: string) => (
    <label className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-snug text-ink">
      <input type="radio" name="ai-manual" checked={manual === on} onChange={() => choose(on)} className="mt-0.5 accent-[#0071e3]" />
      {label}
    </label>
  )
  return (
    <div className="flex flex-col gap-2 border-b border-black/[0.06] pb-3">
      <p className="text-[12px] font-medium text-ink-3">{t('aimode.title')}</p>
      {option(true, t('aimode.manual'))}
      {option(false, t('aimode.demo'))}
    </div>
  )
}
