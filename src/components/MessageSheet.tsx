import { useCallback, useEffect, useRef, useState } from 'react'
import { z } from 'zod'
import { errorText, useI18n } from '../i18n/context'
import { copyText, draftRecruiterMessage } from '../lib/api'
import type { Market } from '../lib/markets'
import { agentPrompt, MESSAGE_SYSTEM, messagePrompt } from '../lib/prompts'
import { RecruiterMessageSchema, type RecruiterMessageRequest } from '../lib/schemas'
import { Button, Spinner } from './ui/Button'
import { Icon } from './ui/Icon'
import { NavButton, Sheet } from './ui/Sheet'

interface MessageSheetProps {
  job: RecruiterMessageRequest['job']
  market: Market
  profile: string
  profileEmpty: boolean
  onClose: () => void
}

/** Drafts a first message to a recruiter (a BOSS直聘 greeting in China). */
export function MessageSheet({ job, market, profile, profileEmpty, onClose }: MessageSheetProps) {
  const { t } = useI18n()
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState<'message' | 'prompt' | null>(null)
  const { company, role, location, jd } = job
  const request: RecruiterMessageRequest = { profile, market, job: { company, role, location, jd } }

  const generate = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await draftRecruiterMessage({ profile, market, job: { company, role, location, jd } })
      setMessage(result.message.trim())
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setLoading(false)
    }
  }, [profile, market, company, role, location, jd, t])

  // Draft once on open, if there's a profile to draw from. The ref also keeps
  // StrictMode's double effect run from drafting (and billing) twice.
  const started = useRef(false)
  useEffect(() => {
    if (started.current || profileEmpty) return
    started.current = true
    void generate()
  }, [profileEmpty, generate])

  const copy = async (what: 'message' | 'prompt') => {
    const text = what === 'message' ? message : agentPrompt(MESSAGE_SYSTEM, messagePrompt(request), z.toJSONSchema(RecruiterMessageSchema))
    if (await copyText(text)) {
      setCopied(what)
      setTimeout(() => setCopied(null), 1500)
    }
  }

  return (
    <Sheet
      onClose={onClose}
      labelledBy="message-title"
      nav={[
        <span key="l" />,
        <h2 key="c" id="message-title" className="text-[15px] font-semibold text-ink">
          {t('message.title')}
        </h2>,
        <NavButton key="r" strong onClick={onClose}>
          {t('modal.done')}
        </NavButton>,
      ]}
    >
      <div className="flex flex-col gap-4 overflow-y-auto px-4 pt-5 pb-6 sm:px-5">
        <p className="px-1 text-[13px] leading-relaxed text-ink-2">
          <b className="font-medium text-ink">
            {job.company} · {job.role}
          </b>
          <br />
          {t(market === 'cn' ? 'message.intro.cn' : 'message.intro.my')}
        </p>
        {profileEmpty && <p className="rounded-2xl bg-white px-4 py-3 text-[13px] text-ink-2">{t('fit.profileFirst')}</p>}
        {loading ? (
          <div className="flex items-center gap-3 rounded-2xl bg-white px-4 py-6 text-[13px] text-ink-2">
            <Spinner className="text-ink-3" />
            {t('message.loading')}
          </div>
        ) : (
          message && (
            <textarea
              rows={6}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="block w-full resize-y rounded-2xl bg-white px-4 py-3 text-[14px] leading-relaxed text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.03)] focus:shadow-[0_0_0_3px_rgba(0,113,227,0.18)] focus:outline-none"
            />
          )
        )}
        {error && (
          <p className="flex gap-2.5 rounded-2xl bg-white px-4 py-3 text-[13px] text-[#a2524b]">
            <Icon name="warning" className="mt-0.5 size-4 shrink-0" />
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" icon={copied === 'message' ? 'check' : 'copy'} disabled={!message || loading} onClick={() => copy('message')}>
            {copied === 'message' ? t('fit.copied') : t('fit.copy')}
          </Button>
          <Button icon="sparkles" loading={loading} disabled={profileEmpty} onClick={generate}>
            {t('message.regenerate')}
          </Button>
          <Button variant="ghost" icon={copied === 'prompt' ? 'check' : 'clipboard'} className="ml-auto" disabled={profileEmpty} onClick={() => copy('prompt')}>
            {copied === 'prompt' ? t('fit.copied') : t('fit.copyPrompt')}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
