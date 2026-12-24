import { useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { opportunityActions } from '../../lib/actions'
import { cn, formatRelativeDate, midSentence } from '../../lib/format'
import { MARKETS } from '../../lib/markets'
import type { Opportunity, OpportunityState } from '../../lib/opportunities'
import { Icon } from '../ui/Icon'
import { sourceLabel } from './labels'

interface OpportunityCardProps {
  opp: Opportunity
  state: OpportunityState
  onSave: () => void
  onHide: () => void
  onView: () => void
  onPrepare: () => void
  /** Prepare, tailor to this JD and wait for confirmation. */
  onOneTap: () => void
  onOpenSource: () => void
}

/** Decision-relevant summary of one opportunity. Title and company lead; the estimate stays quiet. */
export function OpportunityCard({ opp, state, onSave, onHide, onView, onPrepare, onOneTap, onOpenSource }: OpportunityCardProps) {
  const { t, lang, locale } = useI18n()
  const actions = opportunityActions(opp)
  const analysis = opp.analysis
  const reasons = (analysis?.engine === 'ai' && analysis.strong.length ? analysis.strong : opp.reasons).slice(0, 3)
  const concern = opp.concern || (analysis?.engine === 'ai' ? analysis.gaps[0] : '') || ''
  const estimate = analysis?.engine === 'ai' ? analysis.fitEstimate : opp.fitEstimate
  const inProgress = state === 'preparing' || state === 'applied'

  const meta = [
    [opp.location, MARKETS[opp.market].label[lang]].filter(Boolean).join(' · '),
    sourceLabel(opp, t),
    opp.postedDate && t('lead.posted', { when: midSentence(formatRelativeDate(opp.postedDate, t, locale)) }),
    opp.salary,
  ].filter(Boolean)

  const btn = 'inline-flex h-8 items-center gap-1 rounded-full px-3 text-[12.5px] font-medium transition-colors'
  return (
    <article className={cn('flex flex-col rounded-2xl border border-black/[0.04] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-shadow duration-300 hover:shadow-[0_8px_24px_-6px_rgba(0,0,0,0.08)]', state === 'hidden' && 'opacity-60')}>
      <div className="flex items-start gap-3">
        <button type="button" onClick={onView} className="min-w-0 flex-1 text-left">
          <h4 className="text-[15px] leading-5 font-semibold tracking-[-0.01em] text-ink">{opp.title}</h4>
          <p className="mt-0.5 truncate text-[13px] text-ink-2">{opp.company}</p>
        </button>
        {(state === 'saved' || inProgress) && (
          <span className="shrink-0 rounded-full bg-black/[0.05] px-2 py-0.5 text-[11px] font-medium text-ink-2">
            {t(state === 'saved' ? 'd.card.saved' : (`d.state.${state}` as MessageKey))}
          </span>
        )}
      </div>

      <p className="mt-2 text-[12px] leading-relaxed text-ink-3">{meta.join('  ·  ')}</p>
      {!opp.jd.trim() && (
        <p className="mt-2 inline-flex w-fit items-center gap-1 rounded-full bg-[#fcf6ea] px-2 py-0.5 text-[11px] font-medium text-[#94701f]">
          <Icon name="warning" className="size-3" />
          {t('jd.missing')}
        </p>
      )}

      {(reasons.length > 0 || concern) && (
        <div className="mt-3 flex flex-col gap-2 text-[12.5px] leading-relaxed">
          {reasons.length > 0 && (
            <div>
              <p className="text-[11.5px] font-medium text-ink-3">{t('d.card.why')}</p>
              <ul className="mt-0.5 flex flex-col gap-0.5 text-ink-2">
                {reasons.map((r, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="mt-[8px] size-1 shrink-0 rounded-full bg-ink-3/60" />
                    <span className="line-clamp-2">{r}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {concern && (
            <p className="text-ink-2">
              <span className="text-[11.5px] font-medium text-ink-3">{t('d.card.gap')} · </span>
              {concern}
            </p>
          )}
        </div>
      )}

      <div className="mt-3 flex items-center gap-2 text-[11.5px] text-ink-3">
        <span>{t(`d.origin.${opp.origin}` as MessageKey)}</span>
        {estimate !== null && estimate > 0 && <span>· {t('d.card.estimate', { n: estimate })}</span>}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-black/[0.05] pt-3">
        <button type="button" onClick={onSave} disabled={inProgress} className={cn(btn, 'text-ink-2 hover:bg-black/[0.05] hover:text-ink disabled:opacity-40')}>
          <Icon name={state === 'saved' ? 'check' : 'star'} className="size-3.5" />
          {state === 'saved' ? t('d.card.saved') : t('d.card.save')}
        </button>
        <button type="button" onClick={onHide} className={cn(btn, 'text-ink-2 hover:bg-black/[0.05] hover:text-ink')}>
          {state === 'hidden' ? t('d.card.unhide') : t('d.card.hide')}
        </button>
        <button type="button" onClick={onView} className={cn(btn, 'text-ink-2 hover:bg-black/[0.05] hover:text-ink')}>
          {t('d.card.view')}
        </button>
        <a href={actions.open.href} target="_blank" rel="noreferrer" onClick={onOpenSource} className={cn(btn, 'text-ink-2 hover:bg-black/[0.05] hover:text-ink')}>
          {t(actions.open.label)}
          <Icon name="arrowUpRight" className="size-3" />
        </a>
        {!inProgress && (
          <>
            <button type="button" onClick={onPrepare} className={cn(btn, 'ml-auto text-ink-2 hover:bg-black/[0.05] hover:text-ink')}>
              {t(actions.prepare)}
            </button>
            <button type="button" onClick={onOneTap} className={cn(btn, 'bg-[#0071e3] text-white hover:bg-[#0062c4]')}>
              <Icon name="sparkles" className="size-3" />
              {t('ot.tap')}
            </button>
          </>
        )}
      </div>
    </article>
  )
}
