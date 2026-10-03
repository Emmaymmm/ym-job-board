import { useState } from 'react'
import { errorText, useI18n } from '../i18n/context'
import type { MessageKey } from '../i18n/en'
import { analyzeFit, copyText } from '../lib/api'
import { cn, formatRelativeDate, midSentence, todayISO } from '../lib/format'
import { agentPrompt, ANALYZE_SYSTEM, analyzePrompt } from '../lib/prompts'
import { FitAnalysisSchema } from '../lib/schemas'
import { z } from 'zod'
import type { FitAnalysis, JobInput } from '../types/job'
import { Button, Spinner } from './ui/Button'
import { Icon, type IconName } from './ui/Icon'
import { clampScore, scoreTone } from '../lib/score'
import { ScoreRing } from './ui/Score'

const VERDICT: Record<FitAnalysis['verdict'], MessageKey> = {
  strong: 'verdict.strong',
  good: 'verdict.good',
  stretch: 'verdict.stretch',
  weak: 'verdict.weak',
}

interface FitPanelProps {
  form: JobInput
  profile: string
  profileEmpty: boolean
  onJdChange: (jd: string) => void
  onAnalysis: (analysis: FitAnalysis) => void
  onOpenProfile: () => void
}

function Section({ icon, title, items, tone, copyable }: { icon: IconName; title: string; items: string[]; tone: string; copyable?: boolean }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState<number | null>(null)
  if (!items.length) return null
  return (
    <div className="rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.03)]">
      <h4 className="mb-2.5 flex items-center gap-2 text-[13px] font-semibold text-ink">
        <span className={cn('grid size-6 place-items-center rounded-lg', tone)}>
          <Icon name={icon} className="size-3.5" />
        </span>
        {title}
      </h4>
      <ul className="flex flex-col gap-2">
        {items.map((item, i) => (
          <li key={i} className="group/item flex gap-2.5 text-[13px] leading-relaxed text-ink-2">
            <span className="mt-[9px] size-1 shrink-0 rounded-full bg-ink-3/60" />
            <span className="flex-1">{item}</span>
            {copyable && (
              <button
                type="button"
                title={t('fit.copy')}
                onClick={async () => {
                  if (await copyText(item)) {
                    setCopied(i)
                    setTimeout(() => setCopied(null), 1200)
                  }
                }}
                className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md text-ink-3 opacity-0 transition-all group-hover/item:opacity-100 hover:bg-black/5 hover:text-ink"
              >
                <Icon name={copied === i ? 'check' : 'copy'} className="size-3.5" />
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function FitPanel({ form, profile, profileEmpty, onJdChange, onAnalysis, onOpenProfile }: FitPanelProps) {
  const { t, lang, locale } = useI18n()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const analysis = form.analysis
  const canAnalyze = !!form.company.trim() && !!form.role.trim() && !profileEmpty

  const request = () => ({
    language: lang,
    profile,
    job: { company: form.company, role: form.role, location: form.location, link: form.link, jd: form.jd },
  })

  const run = async () => {
    setLoading(true)
    setError('')
    try {
      const result = await analyzeFit(request())
      onAnalysis({ ...result, score: clampScore(result.score), analyzedAt: Date.now() })
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setLoading(false)
    }
  }

  const copyPrompt = async () => {
    const schema = z.toJSONSchema(FitAnalysisSchema)
    if (await copyText(agentPrompt(ANALYZE_SYSTEM, analyzePrompt(request()), schema))) {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {profileEmpty && (
        <button
          type="button"
          onClick={onOpenProfile}
          className="flex items-center gap-3 rounded-2xl bg-[#fcf6ea] px-4 py-3 text-left text-[13px] text-[#94701f] transition-colors hover:bg-[#f9efd9]"
        >
          <Icon name="person" className="size-4 shrink-0" />
          <span className="flex-1">{t('fit.profileFirst')}</span>
          <span className="font-medium">{t('fit.openProfile')}</span>
        </button>
      )}

      <div>
        <p className="px-4 pb-1.5 text-[12px] font-medium tracking-wide text-ink-3 uppercase">{t('fit.jd')}</p>
        <textarea
          rows={7}
          value={form.jd}
          onChange={(e) => onJdChange(e.target.value)}
          placeholder={form.link ? t('fit.jdPhLink') : t('fit.jdPh')}
          className="block w-full resize-y rounded-2xl bg-white px-4 py-3 text-[13px] leading-relaxed text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.03)] placeholder:text-ink-3/70 focus:shadow-[0_0_0_3px_rgba(0,113,227,0.18)] focus:outline-none"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" icon="sparkles" loading={loading} disabled={!canAnalyze} onClick={run}>
          {analysis ? t('fit.reanalyze') : t('fit.analyze')}
        </Button>
        <Button variant="ghost" icon={copied ? 'check' : 'copy'} disabled={!canAnalyze} onClick={copyPrompt} title={t('fit.copyTitle')}>
          {copied ? t('fit.copied') : t('fit.copyPrompt')}
        </Button>
        {analysis && !loading && (
          <span className="ml-auto text-[12px] text-ink-3">
            {t('fit.analyzed', { when: midSentence(formatRelativeDate(todayISO(new Date(analysis.analyzedAt)), t, locale)) })}
          </span>
        )}
      </div>

      {loading && (
        <div className="flex items-center gap-3 rounded-2xl bg-white/70 px-4 py-4 text-[13px] text-ink-2">
          <Spinner className="text-ink-3" />
          {t('fit.loading')}
        </div>
      )}
      {error && (
        <div className="flex gap-2.5 rounded-2xl bg-[#fbefee] px-4 py-3 text-[13px] text-[#a2524b]">
          <Icon name="warning" className="mt-0.5 size-4 shrink-0" />
          {error}
        </div>
      )}

      {analysis && !loading && (
        <div className="animate-rise flex flex-col gap-3">
          <div className="flex items-center gap-4 rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.03)]">
            <ScoreRing score={analysis.score} />
            <div className="min-w-0 flex-1">
              <span className={cn('rounded-full px-2 py-0.5 text-[11.5px] font-semibold', scoreTone(analysis.score).tint, scoreTone(analysis.score).text)}>
                {t(VERDICT[analysis.verdict])}
              </span>
              <p className="mt-1.5 text-[13px] leading-relaxed text-ink">{analysis.summary}</p>
            </div>
          </div>
          <Section icon="check" title={t('fit.match')} items={analysis.matches} tone="bg-[#edf8f1] text-[#2f7d4f]" />
          <Section icon="warning" title={t('fit.gaps')} items={analysis.gaps} tone="bg-[#fcf6ea] text-[#94701f]" />
          <Section icon="sparkles" title={t('fit.highlights')} items={analysis.highlights} tone="bg-[#f4f1fb] text-[#6b5ba8]" />
          <Section icon="clipboard" title={t('fit.resume')} items={analysis.resumeAdditions} tone="bg-[#eef4fc] text-[#3f6fa8]" copyable />
          {analysis.keywords.length > 0 && (
            <div className="rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.03)]">
              <h4 className="mb-2.5 text-[13px] font-semibold text-ink">{t('fit.keywords')}</h4>
              <div className="flex flex-wrap gap-1.5">
                {analysis.keywords.map((k) => (
                  <span key={k} className="rounded-full bg-black/[0.045] px-2.5 py-1 text-[12px] text-ink-2">
                    {k}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

