import { useState } from 'react'
import { errorText, useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { estimateSeconds, fmtDuration } from '../../lib/answerSignals'
import type { ContentState } from '../../lib/resumes'
import { StateTag } from '../resume/StateTag'
import { Button } from '../ui/Button'
import { AutoText, EngineNote, ErrorText, LinkButton } from './ui'

export interface Suggestion {
  text: string
  reasons: Array<{ dimension: string; note: string }>
  engine: 'ai' | 'demo'
}

interface VersionEditorProps {
  text: string
  state: ContentState
  suggestion: Suggestion | null
  /** New or changed facts since the wording was written. Only an indicator. */
  updateAvailable?: boolean
  placeholder?: string
  /** Manual edit. Locked text is read-only until the user unlocks it. */
  onText: (text: string) => void
  onState: (state: ContentState) => void
  onAccept: (text: string) => void
  onReject: () => void
  onOptimize?: () => Promise<void>
  onGenerate?: () => Promise<void>
  generateLabel?: string
  busy?: boolean
}

/**
 * One piece of wording with draft / confirmed / locked states, explicit Optimize
 * (Current / Suggested / Why) and nothing ever replaced without Accept.
 */
export function VersionEditor(p: VersionEditorProps) {
  const { t } = useI18n()
  const [busy, setBusy] = useState<'' | 'opt' | 'gen'>('')
  const [error, setError] = useState('')
  const [editingSug, setEditingSug] = useState<string | null>(null)
  const locked = p.state === 'locked'
  const protectedText = p.state === 'confirmed' || locked
  const run = async (kind: 'opt' | 'gen', fn?: () => Promise<void>) => {
    if (!fn) return
    setBusy(kind)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setBusy('')
    }
  }
  const secs = p.text.trim() ? estimateSeconds(p.text) : 0

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <StateTag state={p.state} />
        {secs > 0 && <span className="text-[11.5px] text-ink-3">{t('sb.spoken', { d: fmtDuration(secs) })}</span>}
        {p.updateAvailable && <span className="text-[11.5px] font-medium text-ink">· {t('sb.updateAvailable')}</span>}
      </div>
      {locked ? (
        <p className="rounded-xl bg-[#f5f5f7] px-3 py-2 text-[13.5px] leading-relaxed break-words whitespace-pre-wrap text-ink">{p.text}</p>
      ) : (
        <AutoText value={p.text} onChange={p.onText} placeholder={p.placeholder} minRows={4} />
      )}
      {p.updateAvailable && <p className="text-[12px] text-ink-3">{t('sb.updateHint')}</p>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {p.onGenerate && (
          <Button className="h-8 px-3" icon="sparkles" loading={busy === 'gen'} disabled={!!busy} onClick={() => void run('gen', p.onGenerate)}>
            {p.generateLabel}
          </Button>
        )}
        {p.onOptimize && p.text.trim() && (
          <Button className="h-8 px-3" loading={busy === 'opt'} disabled={!!busy} onClick={() => void run('opt', p.onOptimize)}>
            {t('re.optimize')}
          </Button>
        )}
        {p.text.trim() && p.state === 'draft' && <LinkButton onClick={() => p.onState('confirmed')}>{t('re.confirm')}</LinkButton>}
        {p.text.trim() && p.state === 'needs_review' && <LinkButton onClick={() => p.onState('confirmed')}>{t('re.confirm')}</LinkButton>}
        {p.text.trim() && p.state === 'confirmed' && <LinkButton onClick={() => p.onState('locked')}>{t('re.lock')}</LinkButton>}
        {locked && <LinkButton onClick={() => p.onState('confirmed')}>{t('re.unlock')}</LinkButton>}
      </div>
      <ErrorText>{error}</ErrorText>
      {protectedText && p.onGenerate && <p className="text-[11.5px] text-ink-3">{t('sb.protectedHint')}</p>}

      {p.suggestion && (
        <div className="mt-1 rounded-xl border border-black/[0.06] bg-white px-3 py-2.5">
          <p className="flex flex-wrap items-center gap-2 text-[11.5px] font-medium text-ink-3">
            {t('re.suggested')}
            <EngineNote engine={p.suggestion.engine} />
          </p>
          <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
            <div className="min-w-0">
              <p className="text-[11px] text-ink-3">{t('sb.current')}</p>
              <p className="text-[13px] leading-relaxed break-words whitespace-pre-wrap text-ink-2">{p.text}</p>
            </div>
            <div className="min-w-0">
              <p className="text-[11px] text-ink-3">{t('re.suggested')}</p>
              {editingSug !== null ? (
                <AutoText value={editingSug} onChange={setEditingSug} minRows={3} />
              ) : (
                <p className="text-[13px] leading-relaxed break-words whitespace-pre-wrap text-ink">{p.suggestion.text}</p>
              )}
            </div>
          </div>
          {p.suggestion.reasons.length > 0 && (
            <div className="mt-2">
              <p className="text-[11px] text-ink-3">{t('re.why')}</p>
              <ul className="mt-0.5 flex flex-col gap-0.5 text-[12.5px] text-ink-2">
                {p.suggestion.reasons.map((r, i) => (
                  <li key={i}>
                    <span className="font-medium text-ink">{t(`dim.${r.dimension}` as MessageKey)}</span> — {r.note}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-2 flex flex-wrap gap-4">
            <LinkButton
              onClick={() => {
                p.onAccept(editingSug ?? p.suggestion!.text)
                setEditingSug(null)
              }}
            >
              {t('re.accept')}
            </LinkButton>
            {editingSug === null && (
              <button type="button" onClick={() => setEditingSug(p.suggestion!.text)} className="text-[12.5px] font-medium text-ink-2 hover:text-ink">
                {t('re.edit')}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                p.onReject()
                setEditingSug(null)
              }}
              className="text-[12.5px] font-medium text-ink-2 hover:text-ink"
            >
              {t('re.reject')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
