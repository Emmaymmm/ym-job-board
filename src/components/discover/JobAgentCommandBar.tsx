import { useState } from 'react'
import { errorText, useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import type { JobAgent } from '../../lib/agent'
import { MARKETS } from '../../lib/markets'
import type { AgentPlan, PlanRequest } from '../../lib/schemas'
import { Button, Spinner } from '../ui/Button'
import { kindLabel } from './labels'

interface JobAgentCommandBarProps {
  agent: JobAgent
  initialText: string
  buildRequest: (instruction: string) => PlanRequest
  onApply: (plan: AgentPlan) => void
  /** Live search; null when unavailable (demo mode). */
  onSearch: ((instruction: string, plan: AgentPlan | null) => void) | null
  searching: boolean
}

const EXAMPLES: MessageKey[] = ['d.cmd.ex1', 'd.cmd.ex2', 'd.cmd.ex3', 'd.cmd.ex4']

/** Natural-language instructions for the Job Agent, interpreted into a visible plan. */
export function JobAgentCommandBar({ agent, initialText, buildRequest, onApply, onSearch, searching }: JobAgentCommandBarProps) {
  const { t, lang } = useI18n()
  const [text, setText] = useState(initialText)
  const [plan, setPlan] = useState<AgentPlan | null>(null)
  const [planMode, setPlanMode] = useState(agent.mode)
  const [applied, setApplied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const ask = async (instruction = text) => {
    if (!instruction.trim()) return
    setBusy(true)
    setError('')
    setApplied(false)
    try {
      setPlan(await agent.interpret(buildRequest(instruction.trim())))
      setPlanMode(agent.mode)
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setBusy(false)
    }
  }

  const rows: Array<[MessageKey, string[]]> = plan
    ? [
        ['d.plan.market', [plan.market === 'unchanged' ? t('d.plan.unchanged') : plan.market === 'both' ? t('d.all') : MARKETS[plan.market].label[lang]]],
        ['d.plan.roles', plan.targetRoles],
        ['d.plan.locations', plan.locations],
        ['d.plan.sources', plan.sources.map((k) => kindLabel(k, t))],
        ['d.plan.include', plan.include],
        ['d.plan.exclude', plan.exclude],
      ]
    : []

  return (
    <div>
      <label htmlFor="agent-command" className="text-[13px] font-semibold text-ink">
        {t('d.cmd.label')}
      </label>
      <div className="mt-2 flex flex-col gap-2 rounded-2xl bg-white p-2 shadow-[0_0_0_1px_rgba(0,0,0,0.06)] focus-within:shadow-[0_0_0_3px_rgba(0,113,227,0.18)] sm:flex-row sm:items-end">
        <textarea
          id="agent-command"
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              void ask()
            }
          }}
          placeholder={t('d.cmd.ph')}
          className="min-h-12 flex-1 resize-none bg-transparent px-2 py-1.5 text-[14px] leading-relaxed text-ink placeholder:text-ink-3/80 focus:outline-none"
        />
        <Button variant="primary" loading={busy} disabled={!text.trim()} onClick={() => void ask()} className="self-end">
          {t('d.cmd.ask')}
        </Button>
      </div>
      <div className="mt-2 -mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
        {EXAMPLES.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setText(t(k))
              void ask(t(k))
            }}
            className="h-7 shrink-0 rounded-full bg-black/[0.04] px-3 text-[12px] text-ink-2 transition-colors hover:bg-black/[0.07] hover:text-ink"
          >
            {t(k)}
          </button>
        ))}
      </div>

      {busy && (
        <p className="mt-3 flex items-center gap-2 text-[13px] text-ink-2">
          <Spinner className="text-ink-3" />
          {t('d.cmd.thinking')}
        </p>
      )}
      {error && <p className="mt-3 text-[13px] text-[#a2524b]">{error}</p>}

      {plan && !busy && (
        <div className="animate-rise mt-3 rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.06)]">
          <p className="text-[11.5px] font-medium text-ink-3">{planMode === 'claude' ? t('d.plan.ai') : t('d.plan.demo')}</p>
          <p className="mt-1 text-[14px] leading-relaxed text-ink">{plan.summary}</p>
          <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-[12.5px] sm:grid-cols-2">
            {rows
              .filter(([, v]) => v.length)
              .map(([k, v]) => (
                <div key={k} className="flex gap-2">
                  <dt className="w-24 shrink-0 text-ink-3">{t(k)}</dt>
                  <dd className="text-ink">{v.join(', ')}</dd>
                </div>
              ))}
          </dl>
          {plan.keywordSuggestions.length > 0 && <p className="mt-2 text-[12.5px] text-ink-2">{t('d.plan.keywords', { n: plan.keywordSuggestions.length })}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button
              disabled={applied}
              icon={applied ? 'check' : undefined}
              onClick={() => {
                onApply(plan)
                setApplied(true)
              }}
            >
              {applied ? t('d.plan.applied') : t('d.plan.apply')}
            </Button>
            {onSearch && (
              <Button variant="primary" loading={searching} onClick={() => onSearch(text.trim(), plan)}>
                {t('d.plan.search')}
              </Button>
            )}
            <Button variant="ghost" className="ml-auto" onClick={() => setPlan(null)}>
              {t('d.plan.dismiss')}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
