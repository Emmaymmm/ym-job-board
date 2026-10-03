import { useEffect, useState } from 'react'
import type { Lang } from '../../../src/shared/autofill'
import { meetingHost } from '../../../src/shared/media/recording'
import { isAtsHost } from '../core/hosts'
import type { AiClient, ExtState, ExtStore, PageTransport } from '../panel/api'
import { Btn, Card, Panel, Seg } from '../panel/Panel'
import type { RecorderClient, TabInfo } from './chromeCompanion'
import { Companion } from './Companion'
import { companionT } from './i18n'
import type { CompanionState, CompanionStore } from './state'

type Mode = 'assistant' | 'companion'

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}

interface Props {
  transport: PageTransport
  store: ExtStore
  ai: AiClient
  companion: CompanionStore
  rec: RecorderClient
  watchTab: (fn: (t: TabInfo | null) => void) => () => void
  hasForm: (tabId: number) => Promise<boolean>
}

/**
 * One side panel, two separate tools. Auto mode picks the obvious one for the
 * current page (a recording in progress always wins); the switch at the top lets
 * the user choose. Nothing starts on its own in either mode.
 */
export function PanelRoot({ transport, store, ai, companion, rec, watchTab, hasForm }: Props) {
  const [st, setSt] = useState<ExtState | null>(null)
  const [cs, setCs] = useState<CompanionState | null>(null)
  const [tab, setTab] = useState<{ url: string; form: boolean } | null>(null)
  const [chosen, setChosen] = useState<Mode | null>(null)

  useEffect(() => {
    void store.get().then(setSt)
    return store.subscribe(setSt)
  }, [store])
  useEffect(() => {
    void companion.get().then(setCs)
    return companion.subscribe(setCs)
  }, [companion])
  useEffect(
    () =>
      watchTab((x) => {
        if (!x) return setTab({ url: '', form: false })
        void hasForm(x.id).then((form) => setTab({ url: x.url, form }))
      }),
    [watchTab, hasForm],
  )

  if (!st || !cs || !tab) return <div className="min-h-dvh bg-[#f5f5f7]" />

  const lang: Lang = st.settings.language !== 'auto' ? st.settings.language : (st.profile?.appLanguage ?? 'en')
  const t = companionT(lang)
  const auto: Mode | null = cs.active ? 'companion' : meetingHost(tab.url) ? 'companion' : tab.form || isAtsHost(hostOf(tab.url)) ? 'assistant' : null
  // While recording, the Companion stays in front (the recording is never hidden).
  const mode: Mode | null = cs.active ? 'companion' : (chosen ?? auto)

  const switcher = (
    <nav aria-label={t('home.title')} className="flex justify-center bg-[#f5f5f7] px-3 pt-3">
      <Seg
        value={mode ?? ''}
        options={[
          ['assistant', t('mode.assistant')],
          ['companion', t('mode.companion')],
        ]}
        onChange={(v) => setChosen(v as Mode)}
      />
    </nav>
  )

  if (mode === 'assistant')
    return (
      <>
        {switcher}
        <Panel transport={transport} store={store} ai={ai} />
      </>
    )

  if (mode === 'companion')
    return (
      <>
        {/* While recording, nothing else competes for attention. */}
        {!cs.active && switcher}
        <div className="flex min-h-dvh flex-col gap-3 bg-[#f5f5f7] p-3 text-ink">
          <header>
            <h1 className="text-[15px] font-semibold tracking-[-0.01em]">{t('title')}</h1>
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-3">{t('tagline')}</p>
          </header>
          <Companion t={t} st={st} cs={cs} store={store} companion={companion} rec={rec} tabUrl={tab.url} />
        </div>
      </>
    )

  return (
    <div className="flex min-h-dvh flex-col gap-3 bg-[#f5f5f7] p-3 text-ink">
      <h1 className="text-[15px] font-semibold tracking-[-0.01em]">{t('home.title')}</h1>
      <Card>
        <p className="text-[12.5px] text-ink-2">{t('home.body')}</p>
        <div className="mt-2.5 flex flex-col items-start gap-2">
          <Btn onClick={() => setChosen('assistant')}>{t('home.assistant')}</Btn>
          <Btn onClick={() => setChosen('companion')}>{t('home.companion')}</Btn>
        </div>
      </Card>
    </div>
  )
}
