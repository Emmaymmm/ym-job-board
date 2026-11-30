// Market-specific actions for a job or lead: where to open it, and whether a
// recruiter message can be drafted.
import type { MessageKey } from '../i18n/en'
import type { Market } from './markets'

export interface ActionTarget {
  company: string
  role: string
  link: string
}

export type JobAction =
  | { id: string; label: MessageKey; kind: 'link'; href: string }
  | { id: 'message'; label: MessageKey; kind: 'message' }

const enc = encodeURIComponent
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

const JOB_BOARD_HOSTS = /(zhipin|linkedin|jobstreet|hiredly|xiaohongshu|indeed|glassdoor|liepin|lagou|51job|zhaopin)\./i

/** The posting itself when it's on the company's own site, otherwise a search for its careers page. */
function companySite(t: ActionTarget, market: Market): string {
  if (t.link && !JOB_BOARD_HOSTS.test(t.link)) return t.link
  const q = market === 'cn' ? `${t.company} 招聘 官网` : `${t.company} careers`
  return `https://www.bing.com/search?q=${enc(q)}`
}

export function jobActions(t: ActionTarget, market: Market): JobAction[] {
  const query = `${t.company} ${t.role}`.trim()
  if (market === 'cn') {
    return [
      { id: 'boss', label: 'action.openBoss', kind: 'link', href: `https://www.zhipin.com/web/geek/job?query=${enc(query)}` },
      { id: 'company', label: 'action.openCompany', kind: 'link', href: companySite(t, market) },
      { id: 'message', label: 'action.recruiterMessage', kind: 'message' },
    ]
  }
  return [
    {
      id: 'linkedin',
      label: 'action.openLinkedIn',
      kind: 'link',
      href: `https://www.linkedin.com/jobs/search/?keywords=${enc(query)}&location=Malaysia`,
    },
    { id: 'jobstreet', label: 'action.openJobStreet', kind: 'link', href: `https://my.jobstreet.com/${slug(query) || 'all'}-jobs` },
    { id: 'company', label: 'action.openCompany', kind: 'link', href: companySite(t, market) },
  ]
}

/** Source-aware actions for a Discover opportunity. Nothing here submits anything. */
export function opportunityActions(o: { source: import('./schemas').SourceKind; sourceUrl: string; company: string; title: string; market: Market; location?: string }): {
  prepare: MessageKey
  open: { label: MessageKey; href: string }
} {
  const query = `${o.company} ${o.title}`.trim()
  const fallback: Record<typeof o.source, { label: MessageKey; href: string }> = {
    boss: { label: 'action.openBoss', href: `https://www.zhipin.com/web/geek/job?query=${enc(query)}` },
    linkedin: {
      label: 'action.openLinkedIn',
      href: `https://www.linkedin.com/jobs/search/?keywords=${enc(query)}&location=${o.market === 'my' ? enc(o.location || 'Malaysia') : 'China'}`,
    },
    jobstreet: { label: 'action.openJobStreet', href: `https://my.jobstreet.com/${slug(query) || 'all'}-jobs` },
    hiredly: { label: 'action.openHiredly', href: 'https://my.hiredly.com/jobs' },
    official: { label: 'action.openCompany', href: companySite({ company: o.company, role: o.title, link: o.sourceUrl }, o.market) },
    xiaohongshu: { label: 'action.openXiaohongshu', href: `https://www.xiaohongshu.com/search_result?keyword=${enc(query)}` },
    other: { label: 'action.openSource', href: `https://www.bing.com/search?q=${enc(query)}` },
  }
  const open = fallback[o.source]
  return {
    prepare: o.source === 'xiaohongshu' ? 'action.prepareOutreach' : 'action.prepareApplication',
    open: { label: open.label, href: o.sourceUrl || open.href },
  }
}
