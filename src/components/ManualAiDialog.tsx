import { useState, useSyncExternalStore } from 'react'
import { cancelManual, getQueue, submitManual, subscribeQueue } from '../ai/manualStore'
import { errorText, useI18n } from '../i18n/context'
import { copyText } from '../lib/api'
import { Button } from './ui/Button'
import { Icon } from './ui/Icon'
import { NavButton, Sheet } from './ui/Sheet'

const CHATGPT = 'https://chatgpt.com/'
const CLAUDE = 'https://claude.ai/new'

/**
 * Member mode: shows the next AI task waiting for the user. They copy the prompt into
 * their own ChatGPT or Claude, then paste the reply back here.
 */
export function ManualAiDialog() {
  const queue = useSyncExternalStore(subscribeQueue, getQueue)
  const current = queue[0]
  if (!current) return null
  return <ManualTask key={current.id} id={current.id} prompt={current.prompt} web={current.web} waiting={queue.length - 1} />
}

function ManualTask({ id, prompt, web, waiting }: { id: string; prompt: string; web: 'search' | 'fetch' | null; waiting: number }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  const [reply, setReply] = useState('')
  const [error, setError] = useState('')

  const copyAndOpen = async (url?: string) => {
    // Start copying while this page still has focus, then open the tab within the same click.
    const done = copyText(prompt)
    if (url) window.open(url, '_blank', 'noopener')
    setCopied(await done)
  }

  const submit = () => {
    setError('')
    try {
      submitManual(id, reply)
    } catch (e) {
      setError(errorText(e, t))
    }
  }

  const step = 'grid size-6 shrink-0 place-items-center rounded-full bg-ink text-[12px] font-semibold text-white'

  return (
    <Sheet
      onClose={() => cancelManual(id)}
      labelledBy="manual-ai-title"
      nav={[
        <NavButton key="l" onClick={() => cancelManual(id)}>
          {t('modal.cancel')}
        </NavButton>,
        <h2 key="c" id="manual-ai-title" className="text-[15px] font-semibold text-ink">
          {t('manual.title')}
        </h2>,
        <NavButton key="r" strong disabled={!reply.trim()} onClick={submit}>
          {t('manual.import')}
        </NavButton>,
      ]}
    >
      <div className="flex flex-col gap-5 overflow-y-auto px-4 pt-5 pb-6 sm:px-5">
        <p className="px-1 text-[13px] leading-relaxed text-ink-2">{t(web === 'search' ? 'manual.introSearch' : 'manual.intro')}</p>

        <section className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.03)]">
          <p className="flex items-center gap-2.5 text-[14px] font-medium text-ink">
            <span className={step}>1</span>
            {t('manual.step1')}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" icon="arrowUpRight" onClick={() => void copyAndOpen(CHATGPT)}>
              {t('manual.openChatGPT')}
            </Button>
            <Button variant="primary" icon="arrowUpRight" onClick={() => void copyAndOpen(CLAUDE)}>
              {t('manual.openClaude')}
            </Button>
            <Button icon={copied ? 'check' : 'copy'} onClick={() => void copyAndOpen()}>
              {copied ? t('fit.copied') : t('manual.copyOnly')}
            </Button>
          </div>
          {web === 'search' && (
            <p className="flex gap-2 rounded-xl bg-[#fff8e6] px-3 py-2 text-[12.5px] leading-relaxed text-[#7a5a00]">
              <Icon name="globe" className="mt-0.5 size-4 shrink-0" />
              {t('manual.searchTip')}
            </p>
          )}
          {copied && <p className="text-[12.5px] text-ink-3">{t('manual.copiedHint')}</p>}
        </section>

        <section className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.03)]">
          <p className="flex items-center gap-2.5 text-[14px] font-medium text-ink">
            <span className={step}>2</span>
            {t('manual.step2')}
          </p>
          <textarea
            rows={8}
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            placeholder={t('manual.pastePh')}
            className="block w-full resize-y rounded-xl bg-black/[0.04] px-3 py-2.5 font-mono text-[12px] leading-relaxed text-ink focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0071e3]/25"
          />
          {error && <p className="text-[13px] text-[#a2524b]">{error}</p>}
          <div>
            <Button variant="primary" icon="check" disabled={!reply.trim()} onClick={submit}>
              {t('manual.import')}
            </Button>
          </div>
        </section>

        {waiting > 0 && <p className="px-1 text-[12.5px] text-ink-3">{t('manual.waiting', { n: waiting })}</p>}
        <p className="px-1 text-[12px] leading-relaxed text-ink-3">{t('manual.footer')}</p>
      </div>
    </Sheet>
  )
}
