import { useState, type ReactNode } from 'react'
import { errorText, useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { opportunityActions } from '../../lib/actions'
import type { JobAgent } from '../../lib/agent'
import type { FeedbackTag } from '../../lib/feedback'
import { formatRelativeDate, hostname } from '../../lib/format'
import { MARKETS } from '../../lib/markets'
import { suggestResumeLanguage, type Opportunity, type OpportunityState, type ResumeLanguage } from '../../lib/opportunities'
import { inferCountry } from '../../lib/countries'
import { VISA_STATES, type StrategyContext } from '../../lib/schemas'
import { Button, Spinner } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Segmented } from '../ui/Segmented'
import { Group, NavButton, Sheet } from '../ui/Sheet'
import { FeedbackChips } from './FeedbackChips'
import { sourceLabel } from './labels'

interface OpportunitySheetProps {
  opp: Opportunity
  state: OpportunityState
  agent: JobAgent
  profile: string
  profileEmpty: boolean
  strategy: StrategyContext
  onUpdate: (patch: Partial<Opportunity>) => void
  onToggleSave: () => void
  onToggleHide: () => void
  onPrepare: () => void
  onOneTap: () => void
  onOpenSource: () => void
  onFeedback: (tag: FeedbackTag) => void
  onOpenTracker: () => void
  onClose: () => void
}

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null
  return (
    <div className="px-4 py-3 not-last:border-b not-last:border-black/[0.06]">
      <p className="text-[12px] font-medium text-ink-3">{title}</p>
      <ul className="mt-1 flex flex-col gap-1 text-[13px] leading-relaxed text-ink">
        {items.map((x, i) => (
          <li key={i} className="flex gap-2">
            <span className="mt-[8px] size-1 shrink-0 rounded-full bg-ink-3/60" />
            <span>{x}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center gap-4 px-4 py-2 not-last:border-b not-last:border-black/[0.06]">
      <span className="w-24 shrink-0 text-[13px] text-ink-3">{label}</span>
      <span className="min-w-0 flex-1 text-right text-[14px] text-ink">{children}</span>
    </div>
  )
}

/** Job Detail for a Discover opportunity. Reads the Profile; never edits it or any résumé. */
export function OpportunitySheet(props: OpportunitySheetProps) {
  const { opp, state, agent, profile, profileEmpty, strategy, onUpdate, onToggleSave, onToggleHide, onPrepare, onOneTap, onOpenSource, onFeedback, onOpenTracker, onClose } = props
  const { t, lang, locale } = useI18n()
  const [analyzing, setAnalyzing] = useState(false)
  const [error, setError] = useState('')
  const actions = opportunityActions(opp)
  const a = opp.analysis
  const inProgress = state === 'preparing' || state === 'applied'

  const analyze = async () => {
    setAnalyzing(true)
    setError('')
    try {
      const result = await agent.analyze({
        language: lang,
        profile,
        strategy,
        opportunity: { market: opp.market, title: opp.title, company: opp.company, location: opp.location, sourceUrl: opp.sourceUrl, jd: opp.jd },
      })
      onUpdate({
        analysis: result,
        // Keep a visa state the user set themselves; otherwise take the evidence-based one.
        ...(opp.visa === 'unknown' ? { visa: result.visa } : {}),
        ...(result.engine === 'ai' ? { fitEstimate: result.fitEstimate } : {}),
      })
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setAnalyzing(false)
    }
  }

  return (
    <Sheet
      onClose={onClose}
      labelledBy="opp-title"
      className="sm:max-w-[640px]"
      nav={[
        <span key="l" />,
        <span key="c" className="text-[15px] font-semibold text-ink">
          {t('d.detail.title')}
        </span>,
        <NavButton key="r" strong onClick={onClose}>
          {t('modal.done')}
        </NavButton>,
      ]}
    >
      <div className="flex flex-col gap-6 overflow-y-auto px-4 pt-5 pb-8 sm:px-5">
        <div className="px-1">
          <h2 id="opp-title" className="text-[22px] leading-tight font-bold tracking-[-0.02em] text-ink">
            {opp.title}
          </h2>
          <p className="mt-1 text-[15px] text-ink-2">{opp.company}</p>
          <p className="mt-1 text-[12px] text-ink-3">{t(`d.origin.${opp.origin}` as MessageKey)}</p>
        </div>

        {/* Actions — nothing here submits an application */}
        {inProgress ? (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-[0_0_0_1px_rgba(0,0,0,0.03)]">
            <span className="flex-1 text-[13px] text-ink-2">{t('d.prepared')}</span>
            <Button onClick={onOpenTracker}>{t('st.open')}</Button>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {!inProgress && (
            <>
              <Button variant="primary" icon="sparkles" onClick={onOneTap}>
                {t('ot.tap')}
              </Button>
              <Button onClick={onPrepare}>{t(actions.prepare)}</Button>
            </>
          )}
          <a
            href={actions.open.href}
            target="_blank"
            rel="noreferrer"
            onClick={onOpenSource}
            className="inline-flex h-9 items-center gap-1 rounded-full bg-white px-4 text-[13px] font-medium text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.08)] transition-colors hover:bg-[#fafafa]"
          >
            {t(actions.open.label)}
            <Icon name="arrowUpRight" className="size-3.5" />
          </a>
          <Button variant="ghost" icon={state === 'saved' ? 'check' : 'star'} disabled={inProgress} onClick={onToggleSave}>
            {state === 'saved' ? t('d.card.saved') : t('d.card.save')}
          </Button>
          <Button variant="ghost" onClick={onToggleHide}>
            {state === 'hidden' ? t('d.card.unhide') : t('d.card.hide')}
          </Button>
        </div>

        <Group>
          <Field label={t('modal.market')}>{MARKETS[opp.market].label[lang]}</Field>
          {opp.location && <Field label={t('modal.location')}>{opp.location}</Field>}
          {opp.salary && <Field label={t('d.detail.salary')}>{opp.salary}</Field>}
          <Field label={t('d.detail.source')}>{sourceLabel(opp, t)}</Field>
          {opp.sourceUrl && (
            <Field label={t('d.detail.sourceUrl')}>
              <a href={opp.sourceUrl} target="_blank" rel="noreferrer" className="text-[#0071e3] hover:underline">
                {hostname(opp.sourceUrl)}
              </a>
            </Field>
          )}
          {opp.postedDate && <Field label={t('d.detail.posted')}>{formatRelativeDate(opp.postedDate, t, locale)}</Field>}
        </Group>

        {/* AI analysis */}
        <div>
          <div className="mb-1.5 flex items-center gap-3 px-4">
            <p className="flex-1 text-[12px] font-medium tracking-wide text-ink-3 uppercase">{t('d.detail.analysis')}</p>
            <Button className="h-8 px-3" loading={analyzing} disabled={profileEmpty} onClick={analyze}>
              {a ? t('fit.reanalyze') : t('d.detail.analyze')}
            </Button>
          </div>
          {profileEmpty && <p className="mb-2 px-4 text-[12.5px] text-ink-3">{t('fit.profileFirst')}</p>}
          {analyzing && (
            <p className="flex items-center gap-2.5 rounded-2xl bg-white px-4 py-4 text-[13px] text-ink-2">
              <Spinner className="text-ink-3" />
              {t('d.detail.analyzing')}
            </p>
          )}
          {error && <p className="rounded-2xl bg-white px-4 py-3 text-[13px] text-[#a2524b]">{error}</p>}
          {a && !analyzing && (
            <div className="overflow-hidden rounded-2xl bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.03)]">
              <p className="border-b border-black/[0.06] px-4 py-2.5 text-[12px] text-ink-3">
                {a.engine === 'demo' ? t('d.detail.demoNote') : t('d.detail.aiNote', { n: a.fitEstimate })} {t('d.detail.readOnly')}
              </p>
              {a.roleSummary && (
                <div className="border-b border-black/[0.06] px-4 py-3">
                  <p className="text-[12px] font-medium text-ink-3">{t('d.match.summary')}</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-ink">{a.roleSummary}</p>
                </div>
              )}
              <List title={t('d.match.strong')} items={a.strong} />
              <List title={t('d.match.partial')} items={a.partial} />
              <List title={t('d.match.gaps')} items={a.gaps} />
              <List title={t('d.match.unknowns')} items={a.unknowns} />
              <List title={t('d.match.facts')} items={a.careerFacts} />
              <List title={t('d.match.projects')} items={a.projects} />
              {a.resumeTrack && <List title={t('d.match.track')} items={[a.resumeTrack]} />}
              <List title={t('d.match.stories')} items={a.stories} />
            </div>
          )}
        </div>

        {opp.market === 'cn' && (
          <Group title={t('d.visa.title')} footer={a?.visaEvidence ? t('d.visa.evidence', { text: a.visaEvidence }) : t('d.visa.none')}>
            <div className="flex min-h-11 items-center gap-3 px-4">
              <span className="flex-1 text-[14px] text-ink">{t(`d.visa.${opp.visa}` as MessageKey)}</span>
              <select
                aria-label={t('d.visa.title')}
                value={opp.visa}
                onChange={(e) => onUpdate({ visa: e.target.value as Opportunity['visa'] })}
                className="bg-transparent py-2 text-right text-[13px] text-ink-2 focus:outline-none"
              >
                {VISA_STATES.map((v) => (
                  <option key={v} value={v}>
                    {t(`d.visa.${v}` as MessageKey)}
                  </option>
                ))}
              </select>
            </div>
          </Group>
        )}

        <Group title={t('d.lang.title')} footer={t('d.lang.hint')}>
          <div className="flex justify-center p-2">
            <Segmented<ResumeLanguage>
              label={t('d.lang.title')}
              size="sm"
              value={opp.resumeLanguage}
              onChange={(resumeLanguage) => onUpdate({ resumeLanguage, resumeLanguageSet: true })}
              options={[
                { value: 'zh', label: t('d.lang.zhOnly') },
                { value: 'en', label: t('d.lang.enOnly') },
                { value: 'both', label: t('d.lang.both') },
              ]}
            />
          </div>
        </Group>

        <Group title={t('d.fb.title')}>
          <div className="p-3">
            <FeedbackChips onSelect={onFeedback} />
          </div>
        </Group>

        <Group title={t('d.detail.jd')}>
          <textarea
            rows={8}
            value={opp.jd}
            onChange={(e) =>
              onUpdate({ jd: e.target.value, ...(opp.resumeLanguageSet ? {} : { resumeLanguage: suggestResumeLanguage(opp.market, e.target.value, inferCountry(opp.location)) }) })
            }
            placeholder={t('d.detail.jdPh')}
            className="block w-full resize-y bg-transparent px-4 py-3 text-[13px] leading-relaxed text-ink placeholder:text-ink-3/70 focus:outline-none"
          />
        </Group>

        <Group title={t('modal.notes')}>
          <textarea
            rows={3}
            value={opp.notes}
            onChange={(e) => onUpdate({ notes: e.target.value })}
            placeholder={t('ph.notes')}
            className="block w-full resize-none bg-transparent px-4 py-3 text-[14px] text-ink placeholder:text-ink-3/70 focus:outline-none"
          />
        </Group>
      </div>
    </Sheet>
  )
}
