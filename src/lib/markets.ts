// Job regions: built-in search sources, keyword language, and saved settings.
// There are two: mainland China ('cn') and Southeast Asia ('my' — Singapore, Malaysia and every other
// country outside mainland China; the id is kept from when this was Malaysia-only so saved data stays valid). Each job also has its own country.
import type { Lang } from '../i18n/context'
import { normalizeUrl } from './format'

const str = (v: unknown) => (typeof v === 'string' ? v : '')

export type Market = 'cn' | 'my'
export const MARKET_IDS: readonly Market[] = ['cn', 'my']
export const isMarket = (v: unknown): v is Market => v === 'cn' || v === 'my'

/** Which languages job-title keywords are searched in. */
export type KeywordMode = 'both' | 'zh' | 'en'

export interface SourceDef {
  id: string
  name: Record<Lang, string>
  /** Empty for "Company Career Pages", which has no single site. */
  url: string
  custom?: boolean
}

interface MarketDef {
  label: Record<Lang, string>
  /** Plain-English context for the AI search prompt. */
  context: string
  defaultKeywords: KeywordMode
  keywordModes: readonly KeywordMode[]
  sources: readonly SourceDef[]
}

const CAREERS = { en: 'Company Career Pages', zh: '公司官网招聘' }

export const MARKETS: Record<Market, MarketDef> = {
  cn: {
    label: { en: 'China', zh: '中国' },
    context:
      'Mainland China (e.g. Beijing, Shanghai, Shenzhen, Hangzhou, Guangzhou). Postings are mostly in Chinese; salaries are usually monthly in RMB, like "20-30K·14薪".',
    defaultKeywords: 'both',
    keywordModes: ['both', 'zh', 'en'],
    sources: [
      { id: 'boss', name: { en: 'BOSS直聘', zh: 'BOSS直聘' }, url: 'https://www.zhipin.com' },
      { id: 'cn-careers', name: CAREERS, url: '' },
      { id: 'cn-linkedin', name: { en: 'LinkedIn', zh: 'LinkedIn 领英' }, url: 'https://www.linkedin.com/jobs' },
      { id: 'xiaohongshu', name: { en: 'Xiaohongshu', zh: '小红书' }, url: 'https://www.xiaohongshu.com' },
    ],
  },
  my: {
    label: { en: 'Southeast Asia', zh: '东南亚' },
    context:
      'Southeast Asia and anywhere else outside mainland China — mainly Singapore, then Malaysia (Kuala Lumpur, Penang) and other countries the candidate asks for. Postings are mostly in English; salaries are usually monthly in the local currency (e.g. MYR/RM, SGD).',
    defaultKeywords: 'en',
    keywordModes: ['en', 'both'],
    sources: [
      { id: 'my-linkedin', name: { en: 'LinkedIn', zh: 'LinkedIn 领英' }, url: 'https://www.linkedin.com/jobs' },
      { id: 'jobstreet', name: { en: 'JobStreet', zh: 'JobStreet' }, url: 'https://my.jobstreet.com' },
      { id: 'hiredly', name: { en: 'Hiredly', zh: 'Hiredly' }, url: 'https://my.hiredly.com' },
      { id: 'my-careers', name: CAREERS, url: '' },
    ],
  },
}

export interface MarketPrefs {
  /** Source id → enabled. Missing ids count as enabled. */
  enabled: Record<string, boolean>
  custom: SourceDef[]
  keywords: KeywordMode
}

export interface MarketSettings {
  /** The market the whole app is showing; each market's data is tracked separately. */
  activeMarket: Market
  markets: Record<Market, MarketPrefs>
}

const defaultPrefs = (m: Market): MarketPrefs => ({ enabled: {}, custom: [], keywords: MARKETS[m].defaultKeywords })

function guessMarket(): Market {
  const langs = typeof navigator === 'undefined' ? [] : navigator.languages ?? [navigator.language]
  return langs.some((l) => /-MY$/i.test(l)) ? 'my' : 'cn'
}

export function parseMarketSettings(raw: unknown): MarketSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const markets = (r.markets && typeof r.markets === 'object' ? r.markets : {}) as Record<string, unknown>
  const parsePrefs = (m: Market): MarketPrefs => {
    const p = (markets[m] && typeof markets[m] === 'object' ? markets[m] : {}) as Record<string, unknown>
    const base = defaultPrefs(m)
    const enabled = p.enabled && typeof p.enabled === 'object' ? (p.enabled as Record<string, unknown>) : {}
    return {
      enabled: Object.fromEntries(Object.entries(enabled).filter(([, v]) => typeof v === 'boolean')) as Record<string, boolean>,
      custom: Array.isArray(p.custom)
        ? p.custom.flatMap((c) => {
            const name = str(c?.name?.en ?? c?.name)
            return typeof c?.id === 'string' && str(c?.url) ? [{ id: c.id, name: { en: name, zh: name }, url: str(c.url), custom: true }] : []
          })
        : [],
      keywords: MARKETS[m].keywordModes.includes(p.keywords as KeywordMode) ? (p.keywords as KeywordMode) : base.keywords,
    }
  }
  return {
    activeMarket: isMarket(r.activeMarket) ? r.activeMarket : isMarket(r.defaultMarket) ? r.defaultMarket : guessMarket(),
    markets: { cn: parsePrefs('cn'), my: parsePrefs('my') },
  }
}

/** Built-in plus custom sources for a market. */
export const allSources = (settings: MarketSettings, m: Market): SourceDef[] => [...MARKETS[m].sources, ...settings.markets[m].custom]

export const isEnabled = (settings: MarketSettings, m: Market, id: string) => settings.markets[m].enabled[id] !== false

export const enabledSources = (settings: MarketSettings, m: Market) => allSources(settings, m).filter((s) => isEnabled(settings, m, s.id))

export function newCustomSource(name: string, url: string): SourceDef {
  const href = normalizeUrl(url)
  let fallback = href
  try {
    fallback = new URL(href).hostname.replace(/^www\./, '')
  } catch {
    // keep the raw URL
  }
  const label = name.trim() || fallback
  return { id: `custom-${crypto.randomUUID()}`, name: { en: label, zh: label }, url: href, custom: true }
}
