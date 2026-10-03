import { useState } from 'react'
import { useI18n } from '../i18n/context'
import { hostname } from '../lib/format'
import { allSources, isEnabled, MARKET_IDS, MARKETS, newCustomSource, type KeywordMode, type Market, type MarketPrefs } from '../lib/markets'
import { useMarket } from '../market/context'
import { Icon } from './ui/Icon'
import { Segmented } from './ui/Segmented'
import { Group } from './ui/Sheet'
import { Switch } from './ui/Switch'

/** "Job Market" settings: default market, per-market sources and keyword language. */
export function MarketSection() {
  const { t, lang } = useI18n()
  const { market, setMarket } = useMarket()

  const marketOptions = MARKET_IDS.map((m) => ({ value: m, label: MARKETS[m].label[lang] }))

  return (
    <>
      <Group title={t('data.market')} footer={t('data.marketFooter')}>
        <div className="flex items-center justify-between gap-3 px-4 py-2.5">
          <span className="flex items-center gap-3.5 text-[14px] text-ink">
            <span className="grid size-8 place-items-center rounded-[9px] bg-[#f5f5f7] text-ink-2">
              <Icon name="pin" className="size-4" />
            </span>
            {t('data.defaultMarket')}
          </span>
          <Segmented
            label={t('data.defaultMarket')}
            size="sm"
            value={market}
            onChange={setMarket}
            options={marketOptions}
          />
        </div>
      </Group>
      {MARKET_IDS.map((m) => (
        <MarketSources key={m} market={m} />
      ))}
    </>
  )
}

/** One market's sources with toggles. `lastSearched` (source id → time) shows when an AI search last used each. */
export function MarketSources({ market, lastSearched }: { market: Market; lastSearched?: Record<string, number> }) {
  const { t, lang, locale } = useI18n()
  const { settings, update } = useMarket()
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const prefs = settings.markets[market]
  const def = MARKETS[market]

  const setPrefs = (fn: (p: MarketPrefs) => MarketPrefs) =>
    update((s) => ({ ...s, markets: { ...s.markets, [market]: fn(s.markets[market]) } }))

  const add = () => {
    if (!url.trim()) return
    const source = newCustomSource(name, url)
    setPrefs((p) => ({ ...p, custom: [...p.custom, source] }))
    setName('')
    setUrl('')
  }

  return (
    <Group title={t('data.sourcesFor', { market: def.label[lang] })} footer={t(market === 'cn' ? 'data.keywordsFooter.cn' : 'data.keywordsFooter.my')}>
      {allSources(settings, market).map((s) => (
        <div key={s.id} className="flex min-h-12 items-center gap-3 border-b border-black/[0.06] px-4">
          <Icon name="globe" className="size-4 shrink-0 text-ink-3" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] text-ink">{s.name[lang]}</span>
            {s.url && <span className="block truncate text-[11.5px] text-ink-3">{hostname(s.url)}</span>}
            {lastSearched && (
              <span className="block text-[11.5px] text-ink-3">
                {lastSearched[s.id] ? t('d.sm.last', { when: new Date(lastSearched[s.id]).toLocaleString(locale) }) : t('d.sm.never')}
              </span>
            )}
          </span>
          {s.custom && (
            <button
              type="button"
              aria-label={t('sources.remove', { name: s.name[lang] })}
              onClick={() => setPrefs((p) => ({ ...p, custom: p.custom.filter((c) => c.id !== s.id) }))}
              className="grid size-7 place-items-center rounded-full text-ink-3 transition-colors hover:bg-black/[0.05] hover:text-ink"
            >
              <Icon name="minus" className="size-4" />
            </button>
          )}
          <Switch
            label={s.name[lang]}
            checked={isEnabled(settings, market, s.id)}
            onChange={(on) => setPrefs((p) => ({ ...p, enabled: { ...p.enabled, [s.id]: on } }))}
          />
        </div>
      ))}
      <form
        className="flex min-h-12 items-center gap-3 border-b border-black/[0.06] px-4 py-2"
        onSubmit={(e) => {
          e.preventDefault()
          add()
        }}
      >
        <Icon name="plus" className="size-4 shrink-0 text-ink-3" />
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('sources.name')}
          className="w-24 shrink-0 bg-transparent text-[14px] text-ink placeholder:text-ink-3/70 focus:outline-none sm:w-32"
        />
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://…"
          inputMode="url"
          autoCapitalize="off"
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent text-[13px] text-ink placeholder:text-ink-3/70 focus:outline-none"
        />
        <button type="submit" disabled={!url.trim()} className="text-[13px] font-medium text-[#0071e3] disabled:text-ink-3/50">
          {t('sources.add')}
        </button>
      </form>
      <div className="flex items-center justify-between gap-3 px-4 py-2.5">
        <span className="text-[14px] text-ink">{t('data.keywords')}</span>
        <Segmented<KeywordMode>
          label={t('data.keywords')}
          size="sm"
          value={prefs.keywords}
          onChange={(keywords) => setPrefs((p) => ({ ...p, keywords }))}
          options={def.keywordModes.map((k) => ({ value: k, label: t(`keywords.${k}`) }))}
        />
      </div>
    </Group>
  )
}
