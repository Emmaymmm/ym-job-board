import { useEffect, useMemo, useState } from 'react'
import { newAutoApply } from '../lib/autoApply'
import { useCareer } from '../career/context'
import { z } from 'zod'
import { AddOpportunitySheet, type AddMode } from '../components/discover/AddOpportunitySheet'
import { FeedbackChips } from '../components/discover/FeedbackChips'
import { JobAgentCommandBar } from '../components/discover/JobAgentCommandBar'
import { OpportunityCard } from '../components/discover/OpportunityCard'
import { OpportunitySheet } from '../components/discover/OpportunitySheet'
import { SearchStrategyPanel, type LearningProposal } from '../components/discover/SearchStrategyPanel'
import { SourceFilter } from '../components/discover/SourceFilter'
import { Chip } from '../components/CountryFilter'
import { MarketSources } from '../components/MarketSection'
import { Button, Spinner } from '../components/ui/Button'
import { Icon } from '../components/ui/Icon'
import { Segmented } from '../components/ui/Segmented'
import { NavButton, Sheet } from '../components/ui/Sheet'
import { usePersistentState } from '../hooks/usePersistentState'
import { errorText, useI18n } from '../i18n/context'
import type { MessageKey } from '../i18n/en'
import { agentFor, type AgentMode } from '../lib/agent'
import { aiStatus, copyText, parseAgentJson } from '../lib/api'
import { feedbackForPrompt, learningProposals, parseFeedback, type FeedbackKind, type FeedbackTag } from '../lib/feedback'
import { countryLabel, SEA_MAIN, seaCountryOf } from '../lib/countries'
import { cn } from '../lib/format'
import { enabledSources, MARKET_IDS, MARKETS, type Market, type SourceDef } from '../lib/markets'
import { applicationFromOpportunity, displayState, findDuplicate, fromSearchResult, isRecommended, newOpportunity, type Opportunity } from '../lib/opportunities'
import { agentPrompt, SEARCH_SYSTEM, searchPrompt } from '../lib/prompts'
import { SearchResultSchema, type AgentPlan, type SearchRequest, type SourceKind } from '../lib/schemas'
import { CRITERIA_KEY, DISCOVER_PREFS_KEY, FEEDBACK_KEY, readKey, STRATEGY_KEY } from '../lib/storage'
import { addProposals, addUnique, isStrategyEmpty, parseCriteria, parseStrategy, toContext, upsertTerm, type MarketStrategy } from '../lib/strategy'
import { useMarket } from '../market/context'
import type { Job, JobInput } from '../types/job'

type Tab = Market | 'both'
type FeedFilter = 'all' | 'recommended' | 'saved' | 'hidden'

interface DiscoverPrefs {
  feed: FeedFilter
  limit: number
  /** Learning proposals the user dismissed, by key. */
  dismissedLearning: string[]
}
function parsePrefs(raw: unknown): DiscoverPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    // "Hidden" isn't restored on reload, so the feed never opens looking empty.
    feed: r.feed === 'recommended' || r.feed === 'saved' ? r.feed : 'all',
    limit: r.limit === 5 || r.limit === 15 ? r.limit : 10,
    dismissedLearning: Array.isArray(r.dismissedLearning) ? r.dismissedLearning.filter((x): x is string => typeof x === 'string') : [],
  }
}

/** Built-in source ids → the kind of source they are. Custom sources count as "other". */
const SOURCE_KIND_BY_ID: Record<string, SourceKind> = {
  boss: 'boss',
  'cn-careers': 'official',
  'cn-linkedin': 'linkedin',
  xiaohongshu: 'xiaohongshu',
  'my-linkedin': 'linkedin',
  jobstreet: 'jobstreet',
  hiredly: 'hiredly',
  'my-careers': 'official',
}
const kindOf = (s: SourceDef): SourceKind => SOURCE_KIND_BY_ID[s.id] ?? 'other'

/** How a source is named in the AI prompt, e.g. "Xiaohongshu (小红书)". */
const promptName = (s: SourceDef) => (s.name.zh && s.name.zh !== s.name.en ? `${s.name.en} (${s.name.zh})` : s.name.en)

const LIMITS = [5, 10, 15] as const
const FEED_FILTERS: FeedFilter[] = ['all', 'recommended', 'saved', 'hidden']

/** Sample opportunities for trying the UI without an API key; always labelled "Demo sample". */
function demoSamples(): Opportunity[] {
  const base = { salary: '', sourceUrl: '', postedDate: '', notes: '' }
  return [
    newOpportunity(
      {
        ...base,
        market: 'cn',
        title: 'AI解决方案顾问',
        company: '示例AI科技（演示）',
        location: '上海',
        salary: '25-40K·14薪',
        source: 'boss',
        sourceName: 'BOSS直聘',
        jd: '岗位职责：\n1. 负责大模型解决方案的客户沟通与落地实施；\n2. 与产品、研发团队协作，推动项目交付。\n任职要求：本科及以上，2年以上AI或SaaS项目经验，优秀的沟通能力，英语可作为工作语言优先。',
      },
      'demo',
    ),
    newOpportunity(
      {
        ...base,
        market: 'cn',
        title: 'AI Product Manager',
        company: 'Example Multinational (Demo)',
        location: 'Shanghai',
        source: 'official',
        sourceName: 'Company careers',
        jd: 'Own the roadmap for an LLM-powered B2B product. Work with engineering and customers across APAC. 3+ years of product management; fluent English and Mandarin. Visa sponsorship is available for international candidates.',
      },
      'demo',
    ),
    newOpportunity(
      {
        ...base,
        market: 'my',
        title: 'AI Solutions Consultant',
        company: 'Example Tech (Demo)',
        location: 'Kuala Lumpur',
        salary: 'RM 8,000 – 11,000',
        source: 'jobstreet',
        sourceName: 'JobStreet',
        jd: 'Client-facing role designing and implementing AI solutions for enterprise customers in Southeast Asia. Experience with Python, SQL and stakeholder management. Some travel required.',
      },
      'demo',
    ),
    newOpportunity(
      {
        ...base,
        market: 'my',
        title: 'Implementation Consultant',
        company: 'Example SaaS (Demo)',
        location: 'Petaling Jaya',
        source: 'linkedin',
        sourceName: 'LinkedIn',
        jd: 'Lead customer onboarding and implementation of our B2B SaaS platform. Strong project management and communication skills. Malay and English required.',
      },
      'demo',
    ),
  ]
}

interface DiscoverPageProps {
  profileMarkdown: string
  profileEmpty: boolean
  jobs: Job[]
  opportunities: Opportunity[]
  setOpportunities: React.Dispatch<React.SetStateAction<Opportunity[]>>
  /** Create a tracker application; returns its id. */
  addApplication: (input: ReturnType<typeof applicationFromOpportunity>) => string
  onOpenProfile: () => void
  onOpenSettings: () => void
  onOpenTracker: () => void
  onOpenStudio: (applicationId: string) => void
  /** Change an existing application (used to start one-tap apply on it). */
  updateJobWith: (id: string, fn: (job: Job) => Partial<JobInput>) => void
}

export function DiscoverPage(props: DiscoverPageProps) {
  const { profileMarkdown, profileEmpty, jobs, opportunities, setOpportunities, addApplication, onOpenProfile, onOpenSettings, onOpenTracker, onOpenStudio, updateJobWith } = props
  const { t, lang } = useI18n()
  const { settings, market } = useMarket()
  const { mode: aiMode } = useCareer()

  // A. Market tab follows the header until changed here; All shows both markets.
  const [tabChoice, setTabChoice] = useState<{ forMarket: Market; tab: Tab }>({ forMarket: market, tab: market })
  const tab: Tab = tabChoice.forMarket === market ? tabChoice.tab : market
  const setTab = (next: Tab) => setTabChoice({ forMarket: market, tab: next })
  const markets: Market[] = tab === 'both' ? [...MARKET_IDS] : [tab]

  const [strategy, setStrategy] = usePersistentState(STRATEGY_KEY, parseStrategy)
  const [feedback, setFeedback] = usePersistentState(FEEDBACK_KEY, parseFeedback)
  const [prefs, setPrefs] = usePersistentState(DISCOVER_PREFS_KEY, parsePrefs)
  const [sourceChoice, setSourceChoice] = useState<{ forTab: Tab; value: SourceKind | 'all' }>({ forTab: tab, value: 'all' })
  const sourceFilter = sourceChoice.forTab === tab ? sourceChoice.value : 'all'

  // Real AI only when the local server reports an API key; otherwise the labelled demo agent.
  const [ai, setAi] = useState<'loading' | AgentMode | 'offline'>('loading')
  useEffect(() => {
    let live = true
    void aiStatus().then((ok) => live && setAi(ok === null ? 'offline' : ok ? 'claude' : 'demo'))
    return () => {
      live = false
    }
  }, [])
  const agent = agentFor(ai === 'claude' ? 'claude' : 'demo')

  const [detailId, setDetailId] = useState<string | null>(null)
  const [addMode, setAddMode] = useState<AddMode | null>(null)
  const [hiddenNotice, setHiddenNotice] = useState<string | null>(null)
  /** Application id of the last opportunity prepared from a card. */
  const [preparedId, setPreparedId] = useState<string | null>(null)
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [notice, setNotice] = useState('')
  const [pasteOpen, setPasteOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  // Search text saved before Sprint 2 prefills the command bar.
  const [initialCommand] = useState(() => parseCriteria(readKey(CRITERIA_KEY))[market])

  const states = useMemo(() => new Map(opportunities.map((o) => [o.id, displayState(o, jobs)])), [opportunities, jobs])
  const stateOf = (o: Opportunity) => states.get(o.id) ?? o.state

  // C. Sources enabled in Settings, per market; disabled ones never appear as filters.
  const enabledByMarket = useMemo(() => Object.fromEntries(MARKET_IDS.map((m) => [m, enabledSources(settings, m)])) as Record<Market, SourceDef[]>, [settings])
  const filterKinds = tab === 'both' ? [] : [...new Set(enabledByMarket[tab].map(kindOf))]

  // D. Feed
  const inMarkets = opportunities.filter((o) => markets.includes(o.market))
  const marketFeed = inMarkets
    .filter((o) => sourceFilter === 'all' || o.source === sourceFilter)
    .filter((o) => {
      const s = stateOf(o)
      if (prefs.feed === 'hidden') return s === 'hidden'
      if (s === 'hidden') return false
      if (prefs.feed === 'saved') return s === 'saved'
      if (prefs.feed === 'recommended') return isRecommended(o, s)
      return true
    })
    .sort((a, b) =>
      prefs.feed === 'recommended'
        ? (b.analysis?.fitEstimate ?? b.fitEstimate ?? 0) - (a.analysis?.fitEstimate ?? a.fitEstimate ?? 0)
        : b.createdAt - a.createdAt,
    )
  // Southeast Asia splits by country: Singapore · Malaysia · any other country found · not stated.
  const [countryChoice, setCountryChoice] = useState<{ forTab: Tab; value: string }>({ forTab: tab, value: 'all' })
  const countryFilter = tab === 'my' && countryChoice.forTab === tab ? countryChoice.value : 'all'
  const countryCounts = useMemo(() => {
    const m = new Map<string, number>(SEA_MAIN.map((c) => [c, 0]))
    if (tab === 'my') for (const o of marketFeed) m.set(seaCountryOf(o.location), (m.get(seaCountryOf(o.location)) ?? 0) + 1)
    return m
  }, [tab, marketFeed])
  const countryOptions = [
    ...SEA_MAIN.map((c) => [c, countryCounts.get(c) ?? 0] as const),
    ...[...countryCounts.entries()].filter(([c]) => c && !(SEA_MAIN as readonly string[]).includes(c)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
    ...(countryCounts.get('') ? [['', countryCounts.get('') ?? 0] as const] : []),
  ]
  const feed = countryFilter === 'all' ? marketFeed : marketFeed.filter((o) => seaCountryOf(o.location) === countryFilter)
  const hasDemo = opportunities.some((o) => o.origin === 'demo')

  const update = (id: string, patch: Partial<Opportunity>) =>
    setOpportunities((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch, updatedAt: Date.now() } : o)))

  const record = (o: Opportunity, kind: FeedbackKind, tag: FeedbackTag | '' = '') =>
    setFeedback((prev) => [...prev, { id: crypto.randomUUID(), market: o.market, opportunityId: o.id, kind, tag, label: `${o.title} — ${o.company}`, createdAt: Date.now() }].slice(-500))

  const toggleSave = (o: Opportunity) => {
    const saved = stateOf(o) === 'saved'
    update(o.id, { state: saved ? 'new' : 'saved' })
    if (!saved) record(o, 'save')
  }
  const toggleHide = (o: Opportunity) => {
    const hidden = stateOf(o) === 'hidden'
    update(o.id, { state: hidden ? 'new' : 'hidden' })
    if (!hidden) {
      record(o, 'hide')
      setHiddenNotice(o.id)
    }
  }
  /** Opportunity → Application: creates (or reuses) a tracker job in Preparing. Never submits anything. */
  const prepare = (o: Opportunity): string => {
    // Reuse the existing application rather than creating a duplicate.
    if (o.applicationId && jobs.some((j) => j.id === o.applicationId)) return o.applicationId
    const id = addApplication(applicationFromOpportunity(o))
    update(o.id, { state: 'preparing', applicationId: id })
    record(o, 'prepare')
    return id
  }
  /**
   * One tap: prepare the application and ask for a résumé tailored to this JD. The Studio
   * then tailors and waits for the user's confirmation; nothing is submitted here.
   */
  const oneTap = (o: Opportunity) => {
    const id = prepare(o)
    updateJobWith(id, (j) =>
      j.autoApply
        ? {}
        : {
            autoApply: { ...newAutoApply(j.link || o.sourceUrl, j.source || o.sourceName), tailorBy: aiMode === 'claude' ? 'app' : 'claude' },
            // Without an API key the scheduled run tailors; the demo rules must not.
            ...(aiMode !== 'claude' && j.studio ? { studio: { ...j.studio, autoTailor: false } } : {}),
          },
    )
    onOpenStudio(id)
  }

  // E. Strategy
  const updateMarketStrategy = (m: Market, fn: (s: MarketStrategy) => MarketStrategy) => setStrategy((prev) => ({ ...prev, [m]: fn(prev[m]) }))
  const strategyContexts = Object.fromEntries(markets.map((m) => [m, toContext(strategy[m])]))

  const applyPlan = (plan: AgentPlan) => {
    const targets: Market[] = plan.market === 'both' ? [...MARKET_IDS] : plan.market === 'unchanged' ? markets : [plan.market]
    if (plan.market !== 'unchanged') setTab(plan.market)
    setStrategy((prev) => {
      const next = { ...prev }
      for (const m of targets) {
        let s = next[m]
        s = { ...s, targetRoles: addUnique(s.targetRoles, plan.targetRoles), locations: addUnique(s.locations, plan.locations) }
        for (const x of plan.exclude) s = upsertTerm(s, x, 'avoid')
        // Proposals only — nothing is activated without the user choosing it. Chinese titles stay with China.
        const suggestions = plan.keywordSuggestions.filter((k) => m === 'cn' || !/[一-鿿]/.test(k.text))
        s = addProposals(s, suggestions.map((k) => ({ text: k.text, bucket: k.bucket, reason: k.reason, from: 'agent' as const })))
        next[m] = s
      }
      return next
    })
    if (plan.sources.length === 1 && targets.length === 1) setSourceChoice({ forTab: targets[0], value: plan.sources[0] })
  }

  // Learning proposals from repeated explicit feedback, until accepted or dismissed.
  const learning: LearningProposal[] =
    tab === 'both'
      ? []
      : learningProposals(feedback, tab)
          .map((p) => ({ key: `${tab}:${p.tag}`, text: p.text, reason: t(`d.fb.${p.tag}` as MessageKey), count: p.count }))
          .filter((p) => !prefs.dismissedLearning.includes(p.key) && !strategy[tab].terms.some((x) => x.text === p.text && x.bucket === 'avoid'))

  // Search (real web search via Claude only; the demo agent has none)
  const searchRequest = (instruction: string, plan: AgentPlan | null): SearchRequest => ({
    language: lang,
    profile: profileMarkdown,
    instruction: [instruction, plan && `Agent interpretation: ${plan.summary}`, plan?.include.length && `Look for: ${plan.include.join(', ')}`].filter(Boolean).join('\n'),
    markets: markets.map((m) => ({
      market: m,
      sources: enabledByMarket[m].filter((s) => tab === 'both' || sourceFilter === 'all' || kindOf(s) === sourceFilter).map((s) => ({ name: promptName(s), url: s.url })),
      keywords: settings.markets[m].keywords,
      strategy: toContext(strategy[m]),
    })),
    feedback: markets.flatMap((m) => feedbackForPrompt(feedback, m)),
    exclude: inMarkets.map((o) => `${o.company} — ${o.title}`).slice(0, 200),
    limit: prefs.limit,
  })

  const receive = (results: z.infer<typeof SearchResultSchema>, origin: 'ai_search' | 'agent_import') => {
    const fresh: Opportunity[] = []
    for (const r of results.opportunities) {
      const o = fromSearchResult({ ...r, market: markets.includes(r.market) ? r.market : markets[0] }, origin)
      if (!o.title.trim() || !o.company.trim() || findDuplicate(o, [...opportunities, ...fresh])) continue
      fresh.push(o)
    }
    setOpportunities((prev) => [...fresh, ...prev])
    const dupes = results.opportunities.length - fresh.length
    const found = fresh.length === 1 ? t('discover.foundOne') : t('discover.found', { n: fresh.length })
    setNotice(fresh.length ? [found, dupes ? t('discover.dupes', { n: dupes }) : ''].join(' ').trim() : t('discover.none'))
  }

  const search = async (instruction: string, plan: AgentPlan | null) => {
    if (!agent.search) return
    const req = searchRequest(instruction, plan)
    setSearching(true)
    setSearchError('')
    setNotice('')
    try {
      receive(await agent.search(req), 'ai_search')
      // Record which sources this search asked Claude to prefer.
      const now = Date.now()
      setStrategy((prev) => {
        const next = { ...prev }
        for (const m of markets) {
          const asked = req.markets.find((x) => x.market === m)?.sources ?? []
          const used = enabledByMarket[m].filter((s) => asked.some((p) => p.name === promptName(s)))
          next[m] = { ...next[m], lastSearched: { ...next[m].lastSearched, ...Object.fromEntries(used.map((s) => [s.id, now])) } }
        }
        return next
      })
    } catch (e) {
      setSearchError(errorText(e, t))
    } finally {
      setSearching(false)
    }
  }

  const copyPrompt = async () => {
    if (await copyText(agentPrompt(SEARCH_SYSTEM, searchPrompt(searchRequest('', null), true), z.toJSONSchema(SearchResultSchema)))) {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }
  }

  const detail = detailId ? opportunities.find((o) => o.id === detailId) : undefined
  const hiddenOpp = hiddenNotice ? opportunities.find((o) => o.id === hiddenNotice) : undefined
  const sourceNames = (m: Market) => enabledByMarket[m].map((s) => s.name[lang]).join(', ')

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-8 pb-24 sm:px-8">
      <p className="text-[13px] font-medium text-ink-3">{t('discover.eyebrow')}</p>
      <h2 className="mt-0.5 text-[32px] leading-tight font-bold tracking-[-0.03em] text-ink">{t('discover.title')}</h2>
      <p className="mt-1.5 max-w-2xl text-[14px] leading-relaxed text-ink-2">{t('d.intro')}</p>

      {/* A. Market switch */}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Segmented<Tab>
          label={t('d.market')}
          value={tab}
          onChange={setTab}
          options={[...MARKET_IDS.map((m) => ({ value: m as Tab, label: MARKETS[m].label[lang] })), { value: 'both', label: t('d.all') }]}
        />
        <span className="ml-auto flex items-center gap-1.5 text-[12px] text-ink-3">
          <span className={cn('size-1.5 rounded-full', ai === 'claude' ? 'bg-ink' : 'bg-ink-3/50')} />
          {ai === 'loading' ? '…' : ai === 'claude' ? t('d.ai.claude') : ai === 'offline' ? t('d.ai.offline') : t('d.ai.demo')}
        </span>
      </div>
      {ai !== 'claude' && ai !== 'loading' && <p className="mt-2 max-w-2xl text-[12px] leading-relaxed text-ink-3">{t('d.ai.demoHint')}</p>}

      {profileEmpty && (
        <button
          type="button"
          onClick={onOpenProfile}
          className="mt-4 flex w-full items-center gap-3 rounded-2xl bg-white px-4 py-3 text-left text-[13px] text-ink-2 shadow-[0_0_0_1px_rgba(0,0,0,0.05)] transition-colors hover:text-ink"
        >
          <Icon name="person" className="size-4 shrink-0" />
          <span className="flex-1">{t('discover.profileNudge')}</span>
          <span className="font-medium">{t('fit.openProfile')}</span>
        </button>
      )}

      {/* B. Job Agent command bar */}
      <div className="mt-6">
        <JobAgentCommandBar
          agent={agent}
          initialText={initialCommand}
          buildRequest={(instruction) => ({ language: lang, profile: profileMarkdown, instruction, market: tab, strategy: strategyContexts })}
          onApply={applyPlan}
          onSearch={agent.search ? (instruction, plan) => void search(instruction, plan) : null}
          searching={searching}
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button icon="sparkles" loading={searching} disabled={!agent.search} onClick={() => void search('', null)}>
            {searching ? t('d.search.searching') : t('d.search.withStrategy')}
          </Button>
          <label className="flex items-center gap-1.5 text-[13px] text-ink-2">
            {t('discover.upTo')}
            <select
              value={prefs.limit}
              onChange={(e) => setPrefs((p) => ({ ...p, limit: Number(e.target.value) }))}
              className="rounded-lg bg-black/[0.05] px-2 py-1 text-[13px] text-ink focus:outline-none"
            >
              {LIMITS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            {t('discover.roles')}
          </label>
          <div className="ml-auto flex gap-1">
            <Button variant="ghost" icon={copied ? 'check' : 'copy'} onClick={copyPrompt} title={t('discover.copyTitle')}>
              {copied ? t('fit.copied') : t('fit.copyPrompt')}
            </Button>
            <Button variant="ghost" icon="clipboard" onClick={() => setPasteOpen(true)} title={t('discover.pasteTitle')}>
              {t('discover.paste')}
            </Button>
          </div>
        </div>
        {!agent.search && ai !== 'loading' && <p className="mt-2 text-[12px] text-ink-3">{t('d.search.demoOff')}</p>}
        {searching && (
          <p className="mt-3 flex items-center gap-2.5 text-[13px] text-ink-2">
            <Spinner className="text-ink-3" />
            {t('d.search.loading')}
          </p>
        )}
        {searchError && <p className="mt-3 text-[13px] text-[#a2524b]">{searchError}</p>}
        {notice && !searching && <p className="mt-3 text-[13px] text-ink-2">{notice}</p>}
      </div>

      {/* C + D. Source filters and opportunity feed */}
      <div className="mt-10 flex flex-wrap items-center gap-3">
        <h3 className="text-[19px] font-semibold tracking-[-0.015em] text-ink">{t('d.feed.title')}</h3>
        <span className="rounded-full bg-black/[0.05] px-2 py-0.5 text-[12px] font-medium text-ink-2 tabular-nums">{feed.length}</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Segmented<FeedFilter>
            label={t('d.feed.show')}
            size="sm"
            value={prefs.feed}
            onChange={(feed) => setPrefs((p) => ({ ...p, feed }))}
            options={FEED_FILTERS.map((f) => ({ value: f, label: t(`d.feed.${f}` as MessageKey) }))}
          />
          <Button icon="plus" className="h-8 px-3" onClick={() => setAddMode('paste')}>
            {t('d.add')}
          </Button>
        </div>
      </div>
      <div className="mt-3">
        <SourceFilter kinds={filterKinds} value={sourceFilter} onChange={(value) => setSourceChoice({ forTab: tab, value })} allMarkets={tab === 'both'} />
      </div>
      {tab === 'my' && (
        <div role="group" aria-label={lang === 'zh' ? '按国家筛选' : 'Filter by country'} className="mt-3 flex gap-2 overflow-x-auto pb-1">
          <Chip active={countryFilter === 'all'} label={lang === 'zh' ? '全部国家' : 'All countries'} count={marketFeed.length} onClick={() => setCountryChoice({ forTab: tab, value: 'all' })} />
          {countryOptions.map(([c, n]) => (
            <Chip
              key={c || '-'}
              active={countryFilter === c}
              label={c ? countryLabel(c, lang) : lang === 'zh' ? '其他' : 'Other'}
              count={n}
              onClick={() => setCountryChoice({ forTab: tab, value: c })}
            />
          ))}
        </div>
      )}

      {preparedId && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-[0_0_0_1px_rgba(0,0,0,0.05)]">
          <Icon name="check" className="size-4 shrink-0 text-ink-2" />
          <span className="min-w-0 flex-1 text-[13px] text-ink">{t('d.prepared')}</span>
          <button type="button" onClick={() => onOpenStudio(preparedId)} className="text-[13px] font-medium text-[#0071e3]">
            {t('st.open')}
          </button>
          <button type="button" onClick={onOpenTracker} className="text-[13px] font-medium text-ink-2 hover:text-ink">
            {t('d.openTracker')}
          </button>
          <button type="button" aria-label={t('d.plan.dismiss')} onClick={() => setPreparedId(null)} className="text-ink-3 hover:text-ink">
            <Icon name="close" className="size-4" />
          </button>
        </div>
      )}
      {hiddenOpp && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-[0_0_0_1px_rgba(0,0,0,0.05)]">
          <span className="text-[13px] text-ink">{t('d.hidden.notice')}</span>
          <FeedbackChips key={hiddenOpp.id} compact onSelect={(tag) => record(hiddenOpp, 'explicit', tag)} />
          <span className="ml-auto flex gap-3">
            <button
              type="button"
              onClick={() => {
                update(hiddenOpp.id, { state: 'new' })
                setHiddenNotice(null)
              }}
              className="text-[13px] font-medium text-[#0071e3]"
            >
              {t('d.undo')}
            </button>
            <button type="button" aria-label={t('d.plan.dismiss')} onClick={() => setHiddenNotice(null)} className="text-ink-3 hover:text-ink">
              <Icon name="close" className="size-4" />
            </button>
          </span>
        </div>
      )}

      {inMarkets.length === 0 ? (
        <div className="mt-4 rounded-3xl border border-dashed border-black/[0.1] px-6 py-10 text-center">
          <p className="text-[15px] font-semibold text-ink">{t('d.empty.title')}</p>
          <p className="mx-auto mt-1 max-w-md text-[13px] leading-relaxed text-ink-2">{t('d.empty.body')}</p>
          {markets.map((m) => (
            <p key={m} className="mt-2 text-[12px] text-ink-3">
              {t('d.empty.sources', { market: MARKETS[m].label[lang], list: sourceNames(m) || '—' })}
            </p>
          ))}
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button variant="primary" icon="sparkles" onClick={() => document.getElementById('agent-command')?.focus()}>
              {t('d.empty.search')}
            </Button>
            <Button onClick={() => setAddMode('paste')}>{t('d.empty.paste')}</Button>
            <Button onClick={() => setAddMode('manual')}>{t('d.add')}</Button>
          </div>
          {!hasDemo && (
            <button type="button" onClick={() => setOpportunities((prev) => [...demoSamples(), ...prev])} className="mt-4 text-[12.5px] font-medium text-ink-3 hover:text-ink">
              {t('d.empty.demo')}
            </button>
          )}
        </div>
      ) : feed.length === 0 ? (
        <p className="mt-4 rounded-3xl border border-dashed border-black/[0.08] px-4 py-8 text-center text-[13px] text-ink-3">{t('d.empty.filtered')}</p>
      ) : (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {feed.map((o) => (
            <OpportunityCard
              key={o.id}
              opp={o}
              state={stateOf(o)}
              onSave={() => toggleSave(o)}
              onHide={() => toggleHide(o)}
              onView={() => setDetailId(o.id)}
              onPrepare={() => setPreparedId(prepare(o))}
              onOneTap={() => oneTap(o)}
              onOpenSource={() => record(o, 'open_source')}
            />
          ))}
        </div>
      )}
      {hasDemo && (
        <button type="button" onClick={() => setOpportunities((prev) => prev.filter((o) => o.origin !== 'demo'))} className="mt-3 text-[12.5px] text-ink-3 hover:text-ink">
          {t('d.removeDemo')}
        </button>
      )}

      {/* E. Search strategy (collapsible; starts collapsed on phones) */}
      <details className="group mt-12" open={typeof window === 'undefined' || window.innerWidth >= 640}>
        <summary className="flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
          <h3 className="text-[19px] font-semibold tracking-[-0.015em] text-ink">{t('d.st.title')}</h3>
          {tab !== 'both' && <span className="text-[13px] text-ink-3">· {MARKETS[tab].label[lang]}</span>}
          <Icon name="chevronRight" className="size-4 text-ink-3 transition-transform group-open:rotate-90" />
        </summary>
        <div className="mt-3">
          {tab === 'both' ? (
            <p className="text-[13px] text-ink-3">{t('d.st.allHint')}</p>
          ) : (
            <>
              <SearchStrategyPanel
                market={tab}
                strategy={strategy[tab]}
                onChange={(fn) => updateMarketStrategy(tab, fn)}
                preferredSources={enabledByMarket[tab].map((s) => s.name[lang])}
                onManageSources={() => document.getElementById('discover-sources')?.scrollIntoView({ behavior: 'smooth' })}
                learning={learning}
                onAcceptLearning={(p) => updateMarketStrategy(tab, (s) => upsertTerm(s, p.text, 'avoid'))}
                onDismissLearning={(p) => setPrefs((x) => ({ ...x, dismissedLearning: [...x.dismissedLearning, p.key] }))}
              />
              {isStrategyEmpty(strategy[tab]) && strategy[tab].proposals.length === 0 && <p className="mt-2 text-[12.5px] text-ink-3">{t('d.st.empty')}</p>}
            </>
          )}
        </div>
      </details>

      {/* F. Search source management (same switches as Settings → Job Market) */}
      <section id="discover-sources" className="mt-12 scroll-mt-24">
        <div className="flex items-center gap-3">
          <h3 className="text-[19px] font-semibold tracking-[-0.015em] text-ink">{t('d.sm.title')}</h3>
          <button type="button" onClick={onOpenSettings} className="ml-auto text-[12.5px] font-medium text-[#0071e3] hover:underline">
            {t('header.settings')}
          </button>
        </div>
        <p className="mt-1 mb-4 text-[13px] text-ink-3">{t('d.sm.intro')}</p>
        <div className={cn('grid gap-6', tab === 'both' && 'md:grid-cols-2')}>
          {markets.map((m) => (
            <MarketSources key={m} market={m} lastSearched={strategy[m].lastSearched} />
          ))}
        </div>
      </section>

      {detail && (
        <OpportunitySheet
          key={detail.id}
          opp={detail}
          state={stateOf(detail)}
          agent={agent}
          profile={profileMarkdown}
          profileEmpty={profileEmpty}
          strategy={toContext(strategy[detail.market])}
          onUpdate={(patch) => update(detail.id, patch)}
          onToggleSave={() => toggleSave(detail)}
          onToggleHide={() => toggleHide(detail)}
          onPrepare={() => onOpenStudio(prepare(detail))}
          onOneTap={() => oneTap(detail)}
          onOpenSource={() => record(detail, 'open_source')}
          onFeedback={(tag) => record(detail, 'explicit', tag)}
          onOpenTracker={() => detail.applicationId && onOpenStudio(detail.applicationId)}
          onClose={() => setDetailId(null)}
        />
      )}
      {addMode && (
        <AddOpportunitySheet
          initialMode={addMode}
          market={tab === 'both' ? market : tab}
          existing={opportunities}
          onAdd={(o) => {
            setOpportunities((prev) => [o, ...prev])
            setAddMode(null)
            setDetailId(o.id)
          }}
          onViewExisting={(id) => {
            setAddMode(null)
            setDetailId(id)
          }}
          onClose={() => setAddMode(null)}
        />
      )}
      {pasteOpen && (
        <PasteSheet
          onClose={() => setPasteOpen(false)}
          onSubmit={(text) => {
            receive(parseAgentJson(text, SearchResultSchema), 'agent_import')
            setPasteOpen(false)
          }}
        />
      )}
    </div>
  )
}

function PasteSheet({ onClose, onSubmit }: { onClose: () => void; onSubmit: (text: string) => void }) {
  const { t } = useI18n()
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const submit = () => {
    try {
      onSubmit(text)
    } catch (e) {
      setError(errorText(e, t))
    }
  }
  return (
    <Sheet
      onClose={onClose}
      labelledBy="paste-title"
      nav={[
        <NavButton key="l" onClick={onClose}>
          {t('modal.cancel')}
        </NavButton>,
        <h2 key="c" id="paste-title" className="text-[15px] font-semibold text-ink">
          {t('paste.title')}
        </h2>,
        <NavButton key="r" strong disabled={!text.trim()} onClick={submit}>
          {t('paste.import')}
        </NavButton>,
      ]}
    >
      <div className="flex flex-col gap-3 overflow-y-auto px-4 pt-5 pb-6 sm:px-5">
        <p className="px-1 text-[13px] leading-relaxed text-ink-2">{t('paste.intro')}</p>
        <textarea
          autoFocus
          rows={12}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setError('')
          }}
          placeholder='{ "opportunities": [ … ] }'
          className="block w-full resize-none rounded-2xl bg-white px-4 py-3 font-mono text-[12px] text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.03)] focus:outline-none"
        />
        {error && <p className="px-1 text-[13px] text-[#a2524b]">{error}</p>}
      </div>
    </Sheet>
  )
}
