import { useState } from 'react'
import type { Market, PendingAction } from '../../../src/shared/autofill'
import { askDeepseek, dumpPage, parseScan, profileSummary, scanPrompt, type PageDump, type ScannedJob } from '../core/jobScan'
import type { ExtState, ExtStore } from './api'

const TXT = {
  zh: {
    title: '扫描本页职位',
    body: '在任何招聘页（Boss、LinkedIn、官网校招页…）点一下，挑出适合你的职位和原因，你再自己点进去看。列表很长的话先往下滚动加载完再扫。',
    scan: '扫描本页',
    scanning: '正在读取页面并分析…',
    keyLabel: 'DeepSeek API key（只存在这个浏览器里）',
    keyHint: '在 job board「设置」里填过 key 的话，点那边的「同步到插件」就会带过来。',
    save: '保存',
    none: '这一页没找到职位。可以先打开职位列表页，或者往下滚动加载更多再扫。',
    found: (n: number) => `找到 ${n} 个职位，按匹配度排序`,
    open: '打开',
    add: '加入看板',
    added: '已加入（打开 job board 时会出现）',
    gap: '注意',
    perm: '需要允许插件读取网页，才能扫描。',
    err: { key: 'DeepSeek key 无效，请重新填写。', balance: 'DeepSeek 余额不足，请先充值。', network: '连不上 DeepSeek，请检查网络。', format: '分析结果格式不对，请再扫一次。', page: '这个页面不能扫描（浏览器内部页面或扩展商店）。' } as Record<string, string>,
    noProfile: '还没从 job board 同步个人资料，匹配度只按页面判断。',
  },
  en: {
    title: 'Scan this page for jobs',
    body: 'On any job page (LinkedIn, company career sites…), pick out the roles that fit you, with reasons. Scroll long lists to load them first.',
    scan: 'Scan this page',
    scanning: 'Reading the page and analysing…',
    keyLabel: 'DeepSeek API key (stays in this browser)',
    keyHint: 'If the key is set in the job board Settings, “Sync to Extension” brings it here.',
    save: 'Save',
    none: 'No jobs found on this page. Open a job list, or scroll to load more, then scan again.',
    found: (n: number) => `${n} jobs found, best fit first`,
    open: 'Open',
    add: 'Add to board',
    added: 'Added (shows up when the job board is open)',
    gap: 'Watch out',
    perm: 'Allow the extension to read web pages to scan them.',
    err: { key: 'The DeepSeek key was rejected — enter it again.', balance: 'Your DeepSeek balance is empty.', network: 'Could not reach DeepSeek.', format: 'Unexpected result — scan again.', page: 'This page cannot be scanned (browser or store page).' } as Record<string, string>,
    noProfile: 'Profile not synced from the job board yet — fit is judged from the page only.',
  },
}

const inferMarket = (loc: string, url: string): Market => (/malaysia|kuala|penang|selangor|johor|马来西亚|吉隆坡|槟城/i.test(`${loc} ${url}`) ? 'my' : 'cn')

/** Reads the active tab. Asks once for permission to read pages (Chrome shows its own prompt). */
async function readActiveTab(): Promise<PageDump | 'perm' | 'page'> {
  // Must be the first await so Chrome still sees the click.
  const ok = await chrome.permissions.request({ origins: ['https://*/*'] })
  if (!ok) return 'perm'
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
  if (tab?.id == null || !/^https:/.test(tab.url ?? '')) return 'page'
  try {
    const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: dumpPage })
    return (r?.result as PageDump) ?? 'page'
  } catch {
    return 'page'
  }
}

export function ScanCard({ lang, st, store, queue }: { lang: 'zh' | 'en'; st: ExtState; store: ExtStore; queue: (a: PendingAction) => unknown }) {
  const T = TXT[lang]
  const [busy, setBusy] = useState(false)
  const [jobs, setJobs] = useState<ScannedJob[] | null>(null)
  const [error, setError] = useState('')
  const [keyDraft, setKeyDraft] = useState('')
  const [added, setAdded] = useState<string[]>([])
  const key = st.scan.deepseekKey

  const scan = async () => {
    setError('')
    setBusy(true)
    try {
      const dump = await readActiveTab()
      if (dump === 'perm') return setError(T.perm)
      if (dump === 'page') return setError(T.err.page)
      const { system, user } = scanPrompt(dump, profileSummary(st.profile, st.scan.preferences), lang)
      setJobs(parseScan(await askDeepseek(key, system, user), dump))
      setAdded([])
    } catch (e) {
      const code = e instanceof Error ? e.message : ''
      setError(T.err[code] ?? `${code}`)
    } finally {
      setBusy(false)
    }
  }

  const add = (j: ScannedJob) => {
    void queue({ id: crypto.randomUUID(), at: Date.now(), kind: 'create_application', draft: { company: j.company || '—', role: j.title, location: j.location, link: j.link, jd: [j.reason, j.gap].filter(Boolean).join('\n'), market: inferMarket(j.location, j.link) } })
    setAdded((a) => [...a, j.link + j.title])
  }

  return (
    <div className="rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.05)]">
      <p className="text-[14px] font-semibold text-ink">{T.title}</p>
      <p className="mt-1 text-[12px] leading-relaxed text-ink-3">{T.body}</p>
      {!key ? (
        <div className="mt-3">
          <label className="text-[12px] text-ink-2">{T.keyLabel}</label>
          <div className="mt-1 flex gap-2">
            <input type="password" value={keyDraft} onChange={(e) => setKeyDraft(e.target.value)} placeholder="sk-…" className="min-w-0 flex-1 rounded-lg bg-black/[0.05] px-2.5 py-1.5 text-[13px] focus:outline-none" />
            <button type="button" disabled={!keyDraft.trim()} onClick={() => void store.update((s) => ({ ...s, scan: { ...s.scan, deepseekKey: keyDraft.trim() } }))} className="rounded-lg bg-[#0071e3] px-3 text-[12.5px] font-medium text-white disabled:opacity-40">
              {T.save}
            </button>
          </div>
          <p className="mt-1 text-[11.5px] text-ink-3">{T.keyHint}</p>
        </div>
      ) : (
        <button type="button" disabled={busy} onClick={() => void scan()} className="mt-3 rounded-full bg-[#0071e3] px-4 py-1.5 text-[13px] font-medium text-white disabled:opacity-50">
          {busy ? T.scanning : T.scan}
        </button>
      )}
      {key && !st.profile && <p className="mt-2 text-[11.5px] text-ink-3">{T.noProfile}</p>}
      {error && <p className="mt-2 text-[12.5px] text-[#a2524b]">{error}</p>}
      {jobs && !busy && (
        <div className="mt-3">
          <p className="text-[12px] text-ink-3">{jobs.length ? T.found(jobs.length) : T.none}</p>
          <ul className="mt-2 flex flex-col gap-2">
            {jobs.map((j) => {
              const done = added.includes(j.link + j.title)
              const tone = j.fit >= 75 ? 'bg-[#e3f4e8] text-[#1d7a3a]' : j.fit >= 50 ? 'bg-[#fff4d6] text-[#8a6100]' : 'bg-black/[0.05] text-ink-3'
              return (
                <li key={j.link + j.title} className="rounded-xl border border-black/[0.06] p-3">
                  <div className="flex items-start gap-2">
                    <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[12px] font-semibold ${tone}`}>{j.fit}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-medium text-ink">{j.title}</p>
                      <p className="text-[12px] text-ink-3">{[j.company, j.location].filter(Boolean).join(' · ')}</p>
                    </div>
                  </div>
                  {j.reason && <p className="mt-1.5 text-[12px] leading-relaxed text-ink-2">{j.reason}</p>}
                  {j.gap && <p className="mt-1 text-[12px] leading-relaxed text-[#8a6100]">{T.gap}：{j.gap}</p>}
                  <div className="mt-2 flex gap-3 text-[12.5px] font-medium">
                    <a href={j.link} target="_blank" rel="noreferrer" className="text-[#0071e3]">{T.open}</a>
                    {done ? <span className="text-ink-3">{T.added}</span> : <button type="button" onClick={() => add(j)} className="text-[#0071e3]">{T.add}</button>}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
