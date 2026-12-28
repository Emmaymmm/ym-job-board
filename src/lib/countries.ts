// Countries a job can be based in. A job stores the English name (e.g. "Singapore");
// any other text the user types is kept as-is. Only mainland China uses the China
// region (Chinese sources, answers and résumé defaults); everywhere else is "Southeast Asia".
import type { Lang } from '../i18n/context'
import type { Market } from './markets'

interface CountryDef {
  name: string
  zh: string
  /** Lower-case city / country words found in a job's location. Latin words match whole words. */
  words: readonly string[]
}

// Order matters: Hong Kong / Taiwan are checked before China.
export const COUNTRIES: readonly CountryDef[] = [
  { name: 'Hong Kong', zh: '中国香港', words: ['hong kong', 'hongkong', 'kowloon', '香港'] },
  { name: 'Taiwan', zh: '中国台湾', words: ['taiwan', 'taipei', 'hsinchu', '台湾', '台北', '新竹'] },
  { name: 'Macau', zh: '中国澳门', words: ['macau', 'macao', '澳门'] },
  {
    name: 'China',
    zh: '中国',
    words: [
      'china', 'beijing', 'shanghai', 'shenzhen', 'hangzhou', 'guangzhou', 'chengdu', 'nanjing', 'wuhan', 'suzhou', "xi'an", 'xian', 'tianjin', 'chongqing', 'xiamen', 'qingdao', 'dalian', 'zhuhai', 'dongguan', 'hefei', 'changsha',
      '中国', '大陆', '北京', '上海', '深圳', '杭州', '广州', '成都', '南京', '武汉', '苏州', '西安', '天津', '重庆', '厦门', '青岛', '大连', '珠海', '东莞', '合肥', '长沙',
    ],
  },
  { name: 'Malaysia', zh: '马来西亚', words: ['malaysia', 'kuala lumpur', 'kl', 'petaling jaya', 'cyberjaya', 'putrajaya', 'penang', 'johor', 'johor bahru', 'selangor', 'shah alam', 'subang', 'ipoh', 'melaka', 'malacca', 'kuching', 'kota kinabalu', '马来西亚', '吉隆坡', '槟城', '新山'] },
  { name: 'Singapore', zh: '新加坡', words: ['singapore', '新加坡'] },
  { name: 'Japan', zh: '日本', words: ['japan', 'tokyo', 'osaka', 'kyoto', 'yokohama', 'fukuoka', '日本', '东京', '大阪'] },
  { name: 'South Korea', zh: '韩国', words: ['korea', 'south korea', 'seoul', 'busan', '韩国', '首尔'] },
  { name: 'Thailand', zh: '泰国', words: ['thailand', 'bangkok', 'chiang mai', '泰国', '曼谷'] },
  { name: 'Vietnam', zh: '越南', words: ['vietnam', 'viet nam', 'hanoi', 'ho chi minh', 'saigon', 'da nang', '越南', '河内', '胡志明'] },
  { name: 'Indonesia', zh: '印度尼西亚', words: ['indonesia', 'jakarta', 'bali', 'surabaya', 'bandung', '印尼', '印度尼西亚', '雅加达'] },
  { name: 'Philippines', zh: '菲律宾', words: ['philippines', 'manila', 'makati', 'cebu', 'taguig', '菲律宾', '马尼拉'] },
  { name: 'India', zh: '印度', words: ['india', 'bangalore', 'bengaluru', 'mumbai', 'delhi', 'hyderabad', 'pune', 'chennai', 'gurgaon', 'gurugram', '印度'] },
  { name: 'Australia', zh: '澳大利亚', words: ['australia', 'sydney', 'melbourne', 'brisbane', 'perth', 'adelaide', 'canberra', '澳大利亚', '澳洲', '悉尼', '墨尔本'] },
  { name: 'New Zealand', zh: '新西兰', words: ['new zealand', 'auckland', 'wellington', '新西兰', '奥克兰'] },
  { name: 'United Arab Emirates', zh: '阿联酋', words: ['uae', 'united arab emirates', 'dubai', 'abu dhabi', '阿联酋', '迪拜'] },
  { name: 'United Kingdom', zh: '英国', words: ['united kingdom', 'uk', 'england', 'london', 'manchester', 'edinburgh', 'cambridge, uk', '英国', '伦敦'] },
  { name: 'Ireland', zh: '爱尔兰', words: ['ireland', 'dublin', '爱尔兰'] },
  { name: 'Germany', zh: '德国', words: ['germany', 'berlin', 'munich', 'münchen', 'hamburg', 'frankfurt', '德国', '柏林', '慕尼黑'] },
  { name: 'France', zh: '法国', words: ['france', 'paris', '法国', '巴黎'] },
  { name: 'Netherlands', zh: '荷兰', words: ['netherlands', 'amsterdam', 'rotterdam', 'eindhoven', '荷兰', '阿姆斯特丹'] },
  { name: 'Canada', zh: '加拿大', words: ['canada', 'toronto', 'vancouver', 'montreal', 'ottawa', '加拿大', '多伦多', '温哥华'] },
  { name: 'United States', zh: '美国', words: ['united states', 'usa', 'u.s.', 'new york', 'san francisco', 'seattle', 'los angeles', 'boston', 'austin', 'chicago', 'bay area', 'silicon valley', '美国', '纽约', '旧金山', '硅谷'] },
]

export const CHINA = 'China'

const BY_NAME = new Map(COUNTRIES.map((c) => [c.name.toLowerCase(), c]))
const ZH_NAME = new Map(COUNTRIES.map((c) => [c.zh, c]))

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const MATCHERS = COUNTRIES.map((c) => ({
  name: c.name,
  re: new RegExp(c.words.map((w) => (/^[\x20-\x7e]+$/.test(w) ? `(?<![a-z])${escape(w)}(?![a-z])` : escape(w))).join('|'), 'i'),
}))

/** The country a location (or any text) points to, or '' when it can't tell. */
export function inferCountry(text: string): string {
  const s = text.trim()
  if (!s) return ''
  return MATCHERS.find((m) => m.re.test(s))?.name ?? ''
}

/**
 * The Southeast Asia country an opportunity's location names first ("越南优先／新加坡" → Vietnam), or ''.
 * Mainland China is skipped: an opportunity in this region isn't a China job even if its notes mention Shanghai.
 */
export function seaCountryOf(location: string): string {
  let best = { name: '', at: Infinity }
  for (const m of MATCHERS) {
    if (m.name === CHINA) continue
    const at = location.search(m.re)
    if (at >= 0 && at < best.at) best = { name: m.name, at }
  }
  return best.name
}

/** Countries always offered first in Southeast Asia, even with no jobs yet. */
export const SEA_MAIN = ['Singapore', 'Malaysia'] as const

/** Canonical spelling for a typed country ("singapore", "新加坡" → "Singapore"); unknown text is kept. */
export function normalizeCountry(text: string): string {
  const s = text.trim()
  if (!s) return ''
  return (BY_NAME.get(s.toLowerCase()) ?? ZH_NAME.get(s))?.name || inferCountry(s) || s
}

export const countryLabel = (country: string, lang: Lang): string => {
  if (!country) return lang === 'zh' ? '未注明' : 'Not set'
  const def = BY_NAME.get(country.toLowerCase())
  return def ? (lang === 'zh' ? def.zh : def.name) : country
}

/** Mainland China uses the China region; every other country uses Southeast Asia. */
export const regionOf = (country: string, fallback: Market): Market => (!country ? fallback : country === CHINA ? 'cn' : 'my')

/** A job's country: what was set, else what its location says, else (older jobs) its region's old country. */
export function countryOf(job: { country?: string; location: string; market: Market }): string {
  if (job.country !== undefined) return job.country
  return inferCountry(job.location) || (job.market === 'cn' ? CHINA : 'Malaysia')
}

// Board filter -------------------------------------------------------------

/** 'all', 'cn' (mainland China), 'intl' (Southeast Asia: every other country), or one country's name prefixed "c:". */
export type CountryFilterValue = 'all' | 'cn' | 'intl' | `c:${string}`

export const parseCountryFilter = (raw: unknown): CountryFilterValue =>
  raw === 'cn' || raw === 'intl' || (typeof raw === 'string' && raw.startsWith('c:')) ? (raw as CountryFilterValue) : 'all'

export function matchesCountry(job: { country?: string; location: string; market: Market }, filter: CountryFilterValue): boolean {
  if (filter === 'all') return true
  const c = countryOf(job)
  if (filter === 'cn') return c === CHINA
  if (filter === 'intl') return c !== CHINA
  return c === filter.slice(2)
}

export function countryFilterLabel(filter: CountryFilterValue, lang: Lang): string {
  if (filter === 'all') return lang === 'zh' ? '全部国家' : 'All countries'
  if (filter === 'cn') return countryLabel(CHINA, lang)
  if (filter === 'intl') return lang === 'zh' ? '东南亚' : 'Southeast Asia'
  return countryLabel(filter.slice(2), lang)
}
