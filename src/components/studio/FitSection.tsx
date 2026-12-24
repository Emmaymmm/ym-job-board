import { useState } from 'react'
import { useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { scoreTone } from '../../lib/score'
import { Spinner } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { fitView } from './fit'
import type { StudioCtx } from './types'
import type { JdAnalysisRun } from './useJdAnalysis'

const card = 'overflow-hidden rounded-2xl bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.04)]'

export function Bullets({ items, tone = 'dot' }: { items: string[]; tone?: 'dot' | 'check' | 'half' | 'gap' }) {
  if (!items.length) return null
  const mark = { dot: 'bg-ink-3/60', check: 'bg-[#6cc391]', half: 'bg-[#e3b765]', gap: 'bg-[#e09a94]' }[tone]
  return (
    <ul className="flex flex-col gap-1.5 text-[13.5px] leading-relaxed text-ink">
      {items.map((x, i) => (
        <li key={i} className="flex gap-2.5">
          <span className={`mt-[8px] size-1.5 shrink-0 rounded-full ${mark}`} />
          <span className="min-w-0 break-words">{x}</span>
        </li>
      ))}
    </ul>
  )
}

function ScoreRing({ score }: { score: number }) {
  const tone = scoreTone(score)
  const r = 26
  const c = 2 * Math.PI * r
  return (
    <div className="relative size-16 shrink-0">
      <svg viewBox="0 0 64 64" className="size-16 -rotate-90">
        <circle cx="32" cy="32" r={r} fill="none" stroke="rgba(0,0,0,0.06)" strokeWidth="6" />
        <circle cx="32" cy="32" r={r} fill="none" stroke={tone.ring} strokeWidth="6" strokeLinecap="round" strokeDasharray={`${(c * score) / 100} ${c}`} />
      </svg>
      <span className={`absolute inset-0 flex items-center justify-center text-[18px] font-bold tabular-nums ${tone.text}`}>{score}</span>
    </div>
  )
}

const verdictKey = (s: number): MessageKey => (s >= 75 ? 'sf.v.strong' : s >= 55 ? 'sf.v.good' : s >= 35 ? 'sf.v.stretch' : 'sf.v.weak')

/** Overview: the JD (already there when the job came with one) and how well the user fits it, and why. */
export function FitSection({ ctx, run }: { ctx: StudioCtx; run: JdAnalysisRun }) {
  const { t } = useI18n()
  const { studio, opp, jd, setJd } = ctx
  const fit = fitView(studio.jdAnalysis, opp)
  const [showJd, setShowJd] = useState(false)
  const [editJd, setEditJd] = useState(false)
  const noJd = !jd.trim()

  return (
    <div className="flex flex-col gap-3">
      <div className={card}>
        {fit ? (
          <div className="p-4">
            <div className="flex items-center gap-4">
              {fit.score !== null && <ScoreRing score={fit.score} />}
              <div className="min-w-0 flex-1">
                <p className="text-[17px] font-semibold text-ink">{fit.score !== null ? t(verdictKey(fit.score)) : t('sf.title')}</p>
                <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-2">
                  {t('sf.why', { strong: fit.strong.length, partial: fit.partial.length, gaps: fit.gaps.length })}
                </p>
                <p className="mt-0.5 text-[11.5px] text-ink-3">{t(fit.engine === 'demo' ? 'sf.byDemo' : fit.from === 'discover' ? 'sf.byDiscover' : 'sf.byClaude')}</p>
              </div>
            </div>
            {fit.summary && <p className="mt-3 text-[13.5px] leading-relaxed text-ink-2">{fit.summary}</p>}
            {fit.strong.length > 0 && (
              <div className="mt-4">
                <p className="mb-1.5 text-[12px] font-medium text-ink-3">{t('sf.strong')}</p>
                <Bullets items={fit.strong.slice(0, 4)} tone="check" />
              </div>
            )}
            {fit.partial.length > 0 && (
              <div className="mt-3">
                <p className="mb-1.5 text-[12px] font-medium text-ink-3">{t('sf.partial')}</p>
                <Bullets items={fit.partial.slice(0, 3)} tone="half" />
              </div>
            )}
            {fit.gaps.length > 0 && (
              <div className="mt-3">
                <p className="mb-1.5 text-[12px] font-medium text-ink-3">{t('sf.gaps')}</p>
                <Bullets items={fit.gaps.slice(0, 3)} tone="gap" />
              </div>
            )}
            {!noJd && (
              <button type="button" disabled={run.busy} onClick={() => void run.analyze()} className="mt-4 text-[12.5px] font-medium text-[#0071e3] disabled:opacity-50">
                {t('sf.reanalyze')}
              </button>
            )}
          </div>
        ) : run.busy ? (
          <p className="flex items-center gap-2 p-4 text-[13px] text-ink-2">
            <Spinner className="text-ink-3" />
            {t('st.analyzing')}
          </p>
        ) : (
          <div className="p-4">
            <p className="text-[15px] font-semibold text-ink">{t('sf.title')}</p>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-3">{noJd ? t('sf.needJd') : t('sf.notYet')}</p>
            {!noJd && (
              <button type="button" onClick={() => void run.analyze()} className="mt-2 text-[13px] font-medium text-[#0071e3]">
                {t('st.analyze')}
              </button>
            )}
          </div>
        )}
        {run.busy && fit && (
          <p className="flex items-center gap-2 border-t border-black/[0.05] px-4 py-2.5 text-[12.5px] text-ink-2">
            <Spinner className="text-ink-3" />
            {t('st.analyzing')}
          </p>
        )}
        {run.error && <p className="border-t border-black/[0.05] px-4 py-2.5 text-[12.5px] text-[#a2524b]">{run.error}</p>}
      </div>

      {/* The JD itself: there already when the job came with one; pasting is only the fallback. */}
      <div className={card}>
        <button type="button" onClick={() => (noJd ? setEditJd(true) : setShowJd((v) => !v))} className="flex w-full items-center gap-3 px-4 py-3 text-left">
          <Icon name="doc" className="size-4 shrink-0 text-ink-3" />
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-medium text-ink">{t('sf.jd')}</span>
            <span className="block truncate text-[12px] text-ink-3">{noJd ? t('sf.jdMissing') : jd.trim().split(/\s*\n\s*/)[0]}</span>
          </span>
          {!noJd && <Icon name="chevronRight" className={`size-4 shrink-0 text-ink-3 transition-transform ${showJd ? 'rotate-90' : ''}`} />}
        </button>
        {showJd && !editJd && !noJd && (
          <div className="border-t border-black/[0.05] px-4 py-3">
            <p className="max-h-[50vh] overflow-y-auto text-[13px] leading-relaxed whitespace-pre-wrap text-ink-2">{jd.trim()}</p>
            <button type="button" onClick={() => setEditJd(true)} className="mt-2 text-[12.5px] font-medium text-[#0071e3]">
              {t('sf.editJd')}
            </button>
          </div>
        )}
        {editJd && (
          <div className="border-t border-black/[0.05] px-4 py-3">
            <textarea
              rows={8}
              autoFocus
              value={jd}
              onChange={(e) => setJd(e.target.value)}
              placeholder={t('st.jdPh')}
              className="block w-full resize-y rounded-xl bg-[#f5f5f7] px-3 py-2 text-[13px] leading-relaxed text-ink placeholder:text-ink-3/70 focus:bg-white focus:outline-none"
            />
            <div className="mt-2 flex items-center gap-3">
              <button type="button" onClick={() => setEditJd(false)} className="text-[12.5px] font-medium text-[#0071e3]">
                {t('sf.doneJd')}
              </button>
              <span className="text-[12px] text-ink-3">{t('sf.jdHint')}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/** Additional JD information: what the role tests most and the person they want, broken down. */
export function RoleBreakdown({ ctx }: { ctx: StudioCtx }) {
  const { t } = useI18n()
  const a = ctx.studio.jdAnalysis
  const [more, setMore] = useState(false)
  if (!a) return <p className={`${card} px-4 py-4 text-[13px] text-ink-3`}>{t(ctx.jd.trim() ? 'sf.notYet' : 'sf.needJd')}</p>
  // "Tested most": what the hiring team cares about, else the must-haves; keywords as chips.
  const tested = a.priorities.length ? a.priorities : a.mustHave.slice(0, 5)
  const person = a.priorities.length ? a.mustHave : a.mustHave.slice(5)
  const extra = a.responsibilities.length + a.unknowns.length + a.stories.length + a.interviewQuestions.length
  // With a short JD there may be no requirements to list: show the rest straight away.
  const main = tested.length + a.keywords.length + person.length + a.niceToHave.length
  const open = more || !main
  if (!main && !extra) return <p className={`${card} px-4 py-4 text-[13px] text-ink-3`}>{t('sf.thin')}</p>
  const block = (title: string, items: string[]) =>
    items.length > 0 && (
      <div className="border-t border-black/[0.05] px-4 py-3 first:border-0">
        <p className="mb-1.5 text-[12px] font-medium text-ink-3">{title}</p>
        <Bullets items={items} />
      </div>
    )
  return (
    <div className={card}>
      {block(t('sf.tested'), tested)}
      {a.keywords.length > 0 && (
        <div className="border-t border-black/[0.05] px-4 py-3 first:border-0">
          <p className="mb-1.5 text-[12px] font-medium text-ink-3">{t('sf.skills')}</p>
          <div className="flex flex-wrap gap-1.5">
            {a.keywords.map((k) => (
              <span key={k} className="rounded-full bg-black/[0.045] px-2.5 py-0.5 text-[12px] text-ink-2">
                {k}
              </span>
            ))}
          </div>
        </div>
      )}
      {block(t('sf.person'), person)}
      {block(t('sf.nice'), a.niceToHave)}
      {open && (
        <>
          {block(t('sf.work'), a.responsibilities)}
          {block(t('sf.unknowns'), a.unknowns)}
          {block(t('jd.stories'), a.stories)}
          {block(t('jd.questions'), a.interviewQuestions)}
        </>
      )}
      {main > 0 && extra > 0 && (
        <button type="button" onClick={() => setMore((v) => !v)} className="w-full border-t border-black/[0.05] px-4 py-2.5 text-left text-[12.5px] font-medium text-[#0071e3]">
          {t(more ? 'sf.less' : 'sf.more')}
        </button>
      )}
    </div>
  )
}
