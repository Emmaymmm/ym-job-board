// Career Copilot (v1.0 PoC): paste a JD once → Analyse → the judgement shows here,
// then follow-up questions. Nothing here writes to the Job Board or queues an action.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CONTEXT_KINDS, profileText, scoreBand, type ContextItem, type CopilotAnalysis, type CopilotMeta, type CopilotStatus, type Recommendation } from '../../../src/lib/copilot'
import type { AutofillProfile, Lang } from '../../../src/shared/autofill'
import type { CopilotClient } from './copilotApi'
import { addContext, addVersion, appendChat, EMPTY_META, latest, newRecord, pendingContext, recordTitle, removeContext, usedContextIds, type AnalysisVersion, type CopilotRecord, type CopilotState, type CopilotStore } from './copilotStore'

const cn = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ')

const S = {
  en: {
    title: 'Career Copilot',
    back: 'Back',
    newAnalysis: 'New Analysis',
    jd: 'Job description',
    jdPlaceholder: 'Paste the full JD once — from LinkedIn, BOSS直聘, 猎聘, Indeed or a company site.',
    details: 'Details (optional)',
    company: 'Company',
    role: 'Role',
    location: 'Location',
    source: 'Source',
    link: 'Link',
    analyse: 'Analyse',
    analysing: 'Analysing with your Claude plan… usually 15–40 s',
    empty: 'Paste the job description first.',
    short: 'Short JD — the analysis will say what it cannot judge.',
    retry: 'Retry',
    noProfile: 'No Career Profile synced, so the analysis cannot use your confirmed facts. Career Workspace → Settings → Application Assistant → Sync to Extension.',
    profileUsed: 'Uses your synced, confirmed profile ({n} facts). Contact details are not sent.',
    'st.ready': 'Claude plan · ready',
    'st.unavailable': 'Career Workspace not running — start it with npm run dev',
    'st.not_logged_in': 'Claude Code not signed in — run `claude`, then /login',
    'st.api_key_auth': 'Claude Code is on API-key billing — sign in with your Claude plan instead',
    'st.cli_missing': 'Claude Code CLI not installed on this computer',
    'st.other': 'Claude unavailable',
    score: 'Fit',
    confidence: 'confidence',
    'conf.high': 'high',
    'conf.medium': 'medium',
    'conf.low': 'low',
    'band.strong': 'strong match',
    'band.consider': 'worth considering',
    'band.conditional': 'conditional',
    'band.low': 'low priority',
    'rec.apply_first': 'Apply first',
    'rec.worth_applying': 'Worth applying',
    'rec.confirm_first': 'Confirm first',
    'rec.skip': 'Skip for now',
    strengths: 'Strengths',
    gaps: 'Gaps & risks',
    verify: 'Check before applying',
    jdLimited: 'The JD is short or incomplete — treat this judgement as provisional.',
    showEvidence: 'Show evidence',
    hideEvidence: 'Hide evidence',
    eligibility: 'Eligibility',
    requirements: 'Requirements',
    opportunity: 'Opportunity value',
    unknowns: 'Unknown',
    decisive: 'Most decisive unknown',
    growth: 'Growth (35%)',
    pay: 'Pay & benefits (35%)',
    brand: 'Company (25%)',
    lifestyle: 'Lifestyle (5%)',
    extracted: 'Read from the JD',
    draft: 'Greeting draft',
    copy: 'Copy',
    copied: 'Copied',
    'el.meets': 'Meets',
    'el.fails': 'Does not meet',
    'el.unknown': 'To confirm',
    'm.proven': 'Proven',
    'm.transferable': 'Transferable',
    'm.gap': 'Gap',
    'src.jd': 'JD',
    'src.profile': 'Profile',
    'src.inferred': 'Inferred',
    'src.unverified': 'Unverified',
    notSaved: 'Analysis only — kept in Copilot history on this browser, not saved to your Job Board.',
    history: 'History',
    versions: 'Versions',
    olderVersion: 'Viewing an earlier version',
    outdated: 'This analysis may be outdated',
    outdatedContext: '{n} new context item(s) since this version',
    outdatedProfile: 'your Career Profile changed',
    includeProfile: 'Include my updated Career Profile',
    reassess: 'Reassess',
    reassessing: 'Reassessing… usually 20–60 s',
    addContext: 'Add context',
    contextScope: 'Bound to this job only — your Career Profile is not changed.',
    ctxKind: 'Type',
    ctxSource: 'From (optional)',
    ctxPlaceholder: 'Paste an HR reply, salary details, a JD revision or evidence about you…',
    ctxAdd: 'Add',
    ctxUsed: 'used in v{v}',
    ctxPending: 'not yet assessed',
    remove: 'Remove',
    'ctx.hr_reply': 'HR reply',
    'ctx.salary': 'Salary / package',
    'ctx.jd_update': 'JD revision',
    'ctx.evidence': 'My evidence',
    'ctx.other': 'Other',
    'src.context': 'Added context',
    changesTitle: 'What changed',
    verdictSame: 'Verdict unchanged ({v})',
    verdictChanged: 'Verdict {a} → {b}',
    scoreChange: 'Fit {a} → {b} ({d})',
    basedOn: 'Based on: {list}',
    updatedProfile: 'updated profile',
    noChanges: 'No material change.',
    historyEmpty: 'No analyses yet. Paste a JD under New Analysis.',
    untitled: 'Untitled role',
    turns: '{n} follow-ups',
    analysedOn: 'Analysed {when}',
    profileChanged: 'Your Career Profile changed after this analysis. Reassess (coming next) will use the update.',
    showJd: 'Show original JD',
    hideJd: 'Hide original JD',
    via: '{model} · {s} s · Claude Code CLI (your Claude plan)',
    mock: 'MOCK — simulated test result, not a real AI analysis',
    ask: 'Ask a follow-up…',
    send: 'Ask',
    asking: 'Thinking…',
    you: 'You',
    copilot: 'Copilot',
  },
  zh: {
    title: '求职分析 Copilot',
    back: '返回',
    newAnalysis: '新分析',
    jd: '岗位描述（JD）',
    jdPlaceholder: '把完整 JD 粘贴一次即可——来自 LinkedIn、BOSS直聘、猎聘、Indeed 或公司官网。',
    details: '补充信息（可选）',
    company: '公司',
    role: '岗位',
    location: '地点',
    source: '来源',
    link: '链接',
    analyse: '分析',
    analysing: '正在用你的 Claude 订阅分析……通常 15–40 秒',
    empty: '请先粘贴岗位描述。',
    short: 'JD 较短——分析会标出无法判断的部分。',
    retry: '重试',
    noProfile: '尚未同步求职资料，分析无法使用你已确认的经历。求职工作台 → 设置 → 申请助手 → 同步到扩展。',
    profileUsed: '使用你已同步并确认的资料（{n} 条事实），不发送联系方式。',
    'st.ready': 'Claude 订阅 · 可用',
    'st.unavailable': '求职工作台未运行——请用 npm run dev 启动',
    'st.not_logged_in': 'Claude Code 未登录——在终端运行 `claude` 后使用 /login',
    'st.api_key_auth': 'Claude Code 当前走 API Key 计费——请改用 Claude 订阅登录',
    'st.cli_missing': '本机未安装 Claude Code CLI',
    'st.other': 'Claude 不可用',
    score: '匹配',
    confidence: '置信度',
    'conf.high': '高',
    'conf.medium': '中',
    'conf.low': '低',
    'band.strong': '强匹配',
    'band.consider': '值得考虑',
    'band.conditional': '有条件',
    'band.low': '低优先',
    'rec.apply_first': '优先投',
    'rec.worth_applying': '值得投',
    'rec.confirm_first': '先确认再投',
    'rec.skip': '暂不投',
    strengths: '关键优势',
    gaps: '缺口 / 风险',
    verify: '投递前需核实',
    jdLimited: 'JD 较短或不完整——以下判断仅供参考。',
    showEvidence: '展开依据',
    hideEvidence: '收起依据',
    eligibility: '资格',
    requirements: '核心要求',
    opportunity: '机会价值',
    unknowns: '未知信息',
    decisive: '最可能改变判断的信息',
    growth: '成长（35%）',
    pay: '收入福利（35%）',
    brand: '公司品牌（25%）',
    lifestyle: '生活方式（5%）',
    extracted: '从 JD 读取',
    draft: '招呼草稿',
    copy: '复制',
    copied: '已复制',
    'el.meets': '符合',
    'el.fails': '明确不符',
    'el.unknown': '待确认',
    'm.proven': '已证实',
    'm.transferable': '可迁移',
    'm.gap': '缺口',
    'src.jd': 'JD 明示',
    'src.profile': '已确认',
    'src.inferred': 'AI 推断',
    'src.unverified': '待核实',
    notSaved: '仅分析——保存在本浏览器的 Copilot 历史中，没有写入 Job Board。',
    history: '历史',
    versions: '版本',
    olderVersion: '正在查看早期版本',
    outdated: '这次分析可能已过期',
    outdatedContext: '此版本之后新增 {n} 条补充材料',
    outdatedProfile: '你的求职资料有更新',
    includeProfile: '纳入更新后的求职资料',
    reassess: '重新评估',
    reassessing: '正在重新评估……通常 20–60 秒',
    addContext: '补充材料',
    contextScope: '只绑定这个岗位，不会修改你的求职资料。',
    ctxKind: '类型',
    ctxSource: '来源（可选）',
    ctxPlaceholder: '粘贴 HR 回复、薪资信息、JD 修订或关于你的补充证据……',
    ctxAdd: '添加',
    ctxUsed: '已用于 v{v}',
    ctxPending: '尚未评估',
    remove: '删除',
    'ctx.hr_reply': 'HR 回复',
    'ctx.salary': '薪资 / 待遇',
    'ctx.jd_update': 'JD 修订',
    'ctx.evidence': '个人证据',
    'ctx.other': '其他',
    'src.context': '补充材料',
    changesTitle: '变化',
    verdictSame: '结论不变（{v}）',
    verdictChanged: '结论 {a} → {b}',
    scoreChange: '匹配 {a} → {b}（{d}）',
    basedOn: '依据：{list}',
    updatedProfile: '更新后的资料',
    noChanges: '没有实质变化。',
    historyEmpty: '还没有分析记录。在「新分析」里粘贴 JD 即可。',
    untitled: '未命名岗位',
    turns: '{n} 轮追问',
    analysedOn: '分析于 {when}',
    profileChanged: '这次分析之后你的求职资料有更新。下一步的 Reassess 会纳入更新。',
    showJd: '查看原 JD',
    hideJd: '收起原 JD',
    via: '{model} · {s} 秒 · Claude Code CLI（你的 Claude 订阅）',
    mock: 'MOCK——模拟测试结果，不是真实 AI 分析',
    ask: '继续追问……',
    send: '追问',
    asking: '思考中……',
    you: '你',
    copilot: 'Copilot',
  },
} as const
type Key = keyof (typeof S)['en']

const REC_STYLE: Record<Recommendation, string> = {
  apply_first: 'bg-[#e3f3e6] text-[#2f6b3a]',
  worth_applying: 'bg-[#e6f0fb] text-[#285a8c]',
  confirm_first: 'bg-[#fbf1dc] text-[#80601c]',
  skip: 'bg-[#f6e4e2] text-[#8c3f37]',
}

type T = (k: Key, vars?: Record<string, string | number>) => string
type Tab = 'new' | 'history'

export function CopilotView({ client, store, profile, uiLang, onLang, onClose }: { client: CopilotClient; store: CopilotStore; profile: AutofillProfile | null; uiLang: Lang; onLang: (l: Lang) => void; onClose: () => void }) {
  const s: T = (k, vars) => {
    let out: string = S[uiLang][k] ?? S.en[k]
    if (vars) for (const [n, v] of Object.entries(vars)) out = out.replaceAll(`{${n}}`, String(v))
    return out
  }
  const [status, setStatus] = useState<CopilotStatus | null | undefined>(undefined)
  const [state, setState] = useState<CopilotState | null>(null)
  const [tab, setTab] = useState<Tab>('new')
  const [openId, setOpenId] = useState<string | null>(null)
  const [jd, setJd] = useState('')
  const [meta, setMeta] = useState<CopilotMeta>(EMPTY_META)
  const [showDetails, setShowDetails] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [hint, setHint] = useState('')
  // The analysis request the New Analysis screen is waiting for; others are saved but never shown here.
  const current = useRef('')

  useEffect(() => {
    void client.status().then(setStatus)
  }, [client])
  useEffect(() => {
    void store.get().then((st) => {
      setState(st)
      setJd(st.draft.jd)
      setMeta(st.draft.meta)
      if (st.draft.meta.company || st.draft.meta.role || st.draft.meta.location || st.draft.meta.source || st.draft.meta.link) setShowDetails(true)
    })
  }, [store])

  // Keep the unsent input when the panel closes.
  useEffect(() => {
    if (!state) return
    const h = setTimeout(() => void store.update((x) => ({ ...x, draft: { jd, meta } })), 400)
    return () => clearTimeout(h)
  }, [jd, meta, state, store])

  const save = async (fn: (x: CopilotState) => CopilotState) => setState(await store.update(fn))

  const statusKey: Key = status === undefined ? 'st.other' : status === null ? 'st.unavailable' : status.ready ? 'st.ready' : (`st.${status.code}` as Key) in S.en ? (`st.${status.code}` as Key) : 'st.other'

  const analyse = async () => {
    setHint('')
    if (!jd.trim()) return setHint(s('empty'))
    const id = crypto.randomUUID()
    current.current = id
    const input = { jd, meta, language: uiLang, profile: profileText(profile), profileVersion: profile?.profileVersion ?? '' }
    setBusy(true)
    setError('')
    try {
      const res = await client.analyze({ requestId: id, jd: input.jd, meta: input.meta, profile: input.profile, language: input.language })
      if (res.requestId !== id) throw new Error('Mismatched response')
      const rec = newRecord({ ...input, run: res })
      const mine = current.current === id
      // A finished analysis always lands in History; only the screen still waiting for it opens it.
      await save((x) => ({ ...x, records: [rec, ...x.records], draft: mine ? { jd: '', meta: EMPTY_META } : x.draft }))
      if (mine) {
        setJd('')
        setMeta(EMPTY_META)
        setShowDetails(false)
        setOpenId(rec.id)
        setTab('history')
      }
    } catch (e) {
      if (current.current === id) setError(e instanceof Error ? e.message : String(e))
    } finally {
      if (current.current === id) setBusy(false)
    }
  }

  const startNew = () => {
    current.current = ''
    setBusy(false)
    setError('')
    setHint('')
    setOpenId(null)
    setTab('new')
  }

  const records = state?.records ?? []
  const open = openId ? records.find((r) => r.id === openId) : undefined

  return (
    <div className="flex min-h-dvh flex-col gap-3 bg-[#f5f5f7] p-3 text-ink" data-testid="copilot">
      <header className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-[15px] font-semibold tracking-[-0.01em]">{s('title')}</h1>
          <p className="mt-0.5 inline-flex items-center gap-1 text-[11.5px] text-ink-3" data-testid="copilot-status">
            <span className={cn('size-1.5 rounded-full', status?.ready ? 'bg-ink' : 'bg-ink-3/50')} />
            {s(statusKey)}
          </p>
        </div>
        {/* Same setting as the panel's Settings → Language; also the language analyses are written in. */}
        <div className="flex rounded-full bg-black/[0.05] p-0.5 text-[11.5px] font-medium" data-testid="copilot-lang">
          {(['zh', 'en'] as const).map((l) => (
            <button key={l} type="button" onClick={() => onLang(l)} className={cn('rounded-full px-2 py-0.5', uiLang === l ? 'bg-white text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]' : 'text-ink-3')}>
              {l === 'zh' ? '中' : 'EN'}
            </button>
          ))}
        </div>
        <button type="button" onClick={onClose} className="rounded-full px-2 py-1 text-[12px] text-ink-2 hover:bg-black/[0.05]">
          {s('back')}
        </button>
      </header>

      <div className="flex rounded-full bg-black/[0.05] p-0.5 text-[12.5px] font-medium">
        <TabBtn active={tab === 'new'} onClick={startNew} testId="copilot-tab-new">
          {s('newAnalysis')}
        </TabBtn>
        <TabBtn active={tab === 'history'} onClick={() => (setTab('history'), setOpenId(null))} testId="copilot-tab-history">
          {s('history')} · {records.length}
        </TabBtn>
      </div>

      {tab === 'new' && (
        <Card>
          <label className="text-[12.5px] font-medium text-ink-2" htmlFor="cp-jd">
            {s('jd')}
          </label>
          <textarea id="cp-jd" data-testid="copilot-jd" value={jd} onChange={(e) => setJd(e.target.value)} placeholder={s('jdPlaceholder')} rows={9} disabled={busy} className="mt-1 w-full resize-y rounded-xl bg-[#f5f5f7] p-2 text-[12.5px] leading-relaxed outline-none focus:ring-2 focus:ring-[#0071e3]/30" />
          {jd.trim() && jd.trim().length < 400 && <p className="mt-1 text-[11.5px] text-ink-3">{s('short')}</p>}
          <button type="button" onClick={() => setShowDetails((v) => !v)} className="mt-1 text-[12px] font-medium text-[#0071e3] hover:underline">
            {s('details')}
          </button>
          {showDetails && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(['company', 'role', 'location', 'source'] as const).map((k) => (
                <Input key={k} label={s(k)} value={meta[k]} disabled={busy} onChange={(v) => setMeta((m) => ({ ...m, [k]: v }))} />
              ))}
              <div className="col-span-2">
                <Input label={s('link')} value={meta.link} disabled={busy} onChange={(v) => setMeta((m) => ({ ...m, link: v }))} />
              </div>
            </div>
          )}
          <p className="mt-2 text-[11.5px] leading-relaxed text-ink-3">{profile ? s('profileUsed', { n: profile.facts.length }) : s('noProfile')}</p>
          <div className="mt-2 flex items-center gap-2">
            <Btn primary disabled={busy || !state} onClick={() => void analyse()} testId="copilot-analyse">
              {error ? s('retry') : s('analyse')}
            </Btn>
            {busy && <span className="text-[12px] text-ink-3">{s('analysing')}</span>}
          </div>
          {hint && <p className="mt-2 text-[12.5px] text-[#a2524b]">{hint}</p>}
          {error && (
            <p className="mt-2 text-[12.5px] text-[#a2524b]" data-testid="copilot-error">
              {error}
            </p>
          )}
        </Card>
      )}

      {tab === 'history' && !open && <HistoryList s={s} records={records} onOpen={setOpenId} />}
      {tab === 'history' && open && <RecordView key={open.id} s={s} rec={open} client={client} profile={profile} save={save} onBack={() => setOpenId(null)} />}
    </div>
  )
}

function HistoryList({ s, records, onOpen }: { s: T; records: CopilotRecord[]; onOpen: (id: string) => void }) {
  if (!records.length)
    return (
      <Card>
        <p className="text-[12.5px] text-ink-3">{s('historyEmpty')}</p>
      </Card>
    )
  return (
    <div className="overflow-hidden rounded-2xl bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.05)]" data-testid="copilot-history">
      {records.map((r) => {
        const v = latest(r)
        const { company, role } = recordTitle(r)
        return (
          <button key={r.id} type="button" onClick={() => onOpen(r.id)} data-testid="copilot-history-row" className="flex w-full items-start gap-2 border-b border-black/[0.05] px-3 py-2.5 text-left last:border-0 hover:bg-black/[0.02]">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium">{role || s('untitled')}</p>
              <p className="truncate text-[11.5px] text-ink-3">
                {[company, fmtDate(r.updatedAt, r.language)].filter(Boolean).join(' · ')}
                {r.chat.length > 0 && ` · ${s('turns', { n: r.chat.length / 2 })}`}
              </p>
            </div>
            <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-semibold', REC_STYLE[v.result.recommendation])}>{s(`rec.${v.result.recommendation}`)}</span>
            {r.versions.length > 1 && <span className="shrink-0 rounded-full bg-black/[0.05] px-1.5 py-0.5 text-[11px] text-ink-3">v{r.versions.length}</span>}
            <span className="w-9 shrink-0 text-right text-[12px] font-semibold text-ink-2">{v.result.fitScore}</span>
          </button>
        )
      })}
    </div>
  )
}

function RecordView({ s, rec, client, profile, save, onBack }: { s: T; rec: CopilotRecord; client: CopilotClient; profile: AutofillProfile | null; save: (fn: (x: CopilotState) => CopilotState) => Promise<void>; onBack: () => void }) {
  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState('')
  const [showJd, setShowJd] = useState(false)
  const [viewing, setViewing] = useState<number | null>(null)
  const [ctxKind, setCtxKind] = useState<ContextItem['kind']>('hr_reply')
  const [ctxText, setCtxText] = useState('')
  const [ctxSource, setCtxSource] = useState('')
  const [includeProfile, setIncludeProfile] = useState(false)
  const [reassessing, setReassessing] = useState(false)
  const live = useRef(true)
  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [])
  const v = latest(rec)
  const idx = viewing ?? rec.versions.length - 1
  const shown = rec.versions[idx]
  const prev = idx > 0 ? rec.versions[idx - 1] : null
  const pending = pendingContext(rec)
  const used = usedContextIds(rec)
  const profileChanged = !!profile && profile.profileVersion !== rec.profileVersion
  const outdated = pending.length > 0 || profileChanged

  const ask = async () => {
    const q = question.trim()
    if (!q || asking) return
    const id = crypto.randomUUID()
    setAsking(true)
    setError('')
    try {
      const res = await client.chat({ requestId: id, jd: rec.jd, meta: rec.meta, profile: rec.profile, language: rec.language, analysis: v.result, history: rec.chat, question: q })
      if (res.requestId !== id) throw new Error('Mismatched response')
      // Saved to this record even if another one is open by the time the reply arrives.
      await save((x) => appendChat(x, rec.id, [{ role: 'user', text: q }, { role: 'assistant', text: res.reply }]))
      if (live.current) setQuestion('')
    } catch (e) {
      if (live.current) setError(e instanceof Error ? e.message : String(e))
    } finally {
      if (live.current) setAsking(false)
    }
  }

  const addCtx = async () => {
    if (!ctxText.trim()) return
    await save((x) => addContext(x, rec.id, { id: crypto.randomUUID(), at: Date.now(), kind: ctxKind, text: ctxText.trim().slice(0, 8000), source: ctxSource.trim().slice(0, 300) }))
    if (live.current) {
      setCtxText('')
      setCtxSource('')
    }
  }

  const reassess = async () => {
    if (reassessing) return
    const withProfile = profileChanged && includeProfile
    const prof = withProfile && profile ? { text: profileText(profile), version: profile.profileVersion } : null
    const trigger = { contextIds: pending.map((c) => c.id), profileIncluded: withProfile }
    const id = crypto.randomUUID()
    setReassessing(true)
    setError('')
    try {
      const res = await client.reassess({ requestId: id, jd: rec.jd, meta: rec.meta, profile: prof?.text ?? rec.profile, language: rec.language, previous: v.result, context: rec.context, newContextIds: trigger.contextIds, profileUpdated: withProfile })
      if (res.requestId !== id) throw new Error('Mismatched response')
      await save((x) => addVersion(x, rec.id, res, trigger, prof))
      if (live.current) {
        setViewing(null)
        setIncludeProfile(false)
      }
    } catch (e) {
      // The latest successful version stays in place.
      if (live.current) setError(e instanceof Error ? e.message : String(e))
    } finally {
      if (live.current) setReassessing(false)
    }
  }

  const details = [rec.meta.company, rec.meta.role, rec.meta.location, rec.meta.source, rec.meta.link].filter((x) => x.trim())
  return (
    <>
      <div className="flex items-center justify-between px-1">
        <button type="button" onClick={onBack} className="text-[12px] font-medium text-[#0071e3] hover:underline" data-testid="copilot-back-history">
          ← {s('history')}
        </button>
        <span className="text-[11.5px] text-ink-3">{s('analysedOn', { when: fmtDate(shown.at, rec.language) })}</span>
      </div>

      {rec.versions.length > 1 && (
        <div className="flex flex-wrap items-center gap-1 px-1 text-[12px]" data-testid="copilot-versions">
          <span className="mr-1 text-ink-3">{s('versions')}</span>
          {rec.versions.map((x, i) => (
            <button key={x.id} type="button" onClick={() => setViewing(i === rec.versions.length - 1 ? null : i)} className={cn('rounded-full px-2 py-0.5 font-medium', i === idx ? 'bg-ink text-white' : 'bg-black/[0.05] text-ink-2')}>
              v{i + 1}
            </button>
          ))}
          {idx !== rec.versions.length - 1 && <span className="ml-1 text-[11.5px] text-[#80601c]">{s('olderVersion')}</span>}
        </div>
      )}

      {outdated && idx === rec.versions.length - 1 && (
        <div className="rounded-2xl bg-[#fbf1dc] p-3 text-[12.5px] text-[#80601c]" data-testid="copilot-outdated">
          <p className="font-semibold">{s('outdated')}</p>
          <p className="mt-0.5">
            {[pending.length > 0 && s('outdatedContext', { n: pending.length }), profileChanged && s('outdatedProfile')].filter(Boolean).join(' · ')}
          </p>
          {profileChanged && (
            <label className="mt-2 flex items-center gap-2">
              <input type="checkbox" checked={includeProfile} onChange={(e) => setIncludeProfile(e.target.checked)} data-testid="copilot-include-profile" />
              {s('includeProfile')}
            </label>
          )}
          <div className="mt-2 flex items-center gap-2">
            <Btn primary disabled={reassessing || (pending.length === 0 && !includeProfile)} onClick={() => void reassess()} testId="copilot-reassess">
              {s('reassess')}
            </Btn>
            {reassessing && <span className="text-[12px]">{s('reassessing')}</span>}
          </div>
        </div>
      )}

      {shown.trigger && prev && <ChangesCard s={s} prev={prev} cur={shown} context={rec.context} />}

      <Result s={s} run={shown} />

      <Card>
        <p className="text-[12.5px] font-medium text-ink-2">{s('addContext')}</p>
        <p className="mt-0.5 text-[11.5px] text-ink-3">{s('contextScope')}</p>
        {rec.context.length > 0 && (
          <div className="mt-2 space-y-1.5" data-testid="copilot-context-list">
            {rec.context.map((c, i) => (
              <div key={c.id} className="rounded-xl bg-[#f5f5f7] p-2 text-[12px] leading-relaxed">
                <p className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-ink-3">
                  <b className="text-ink-2">C{i + 1}</b>
                  {s(`ctx.${c.kind}`)} · {fmtDate(c.at, rec.language)}
                  {c.source && ` · ${c.source}`}
                  <span className={cn('rounded-full px-1.5', used.has(c.id) ? 'bg-black/[0.05]' : 'bg-[#fbf1dc] text-[#80601c]')}>{used.has(c.id) ? s('ctxUsed', { v: rec.versions.findIndex((x) => x.trigger?.contextIds.includes(c.id)) + 1 }) : s('ctxPending')}</span>
                  {!used.has(c.id) && (
                    <button type="button" className="ml-auto text-[#a2524b] hover:underline" onClick={() => void save((x) => removeContext(x, rec.id, c.id))}>
                      {s('remove')}
                    </button>
                  )}
                </p>
                <p className="mt-0.5 whitespace-pre-wrap">{c.text}</p>
              </div>
            ))}
          </div>
        )}
        <div className="mt-2 grid grid-cols-2 gap-2">
          <label className="block text-[11.5px] text-ink-3">
            {s('ctxKind')}
            <select value={ctxKind} onChange={(e) => setCtxKind(e.target.value as ContextItem['kind'])} data-testid="copilot-ctx-kind" className="mt-0.5 h-8 w-full rounded-lg bg-[#f5f5f7] px-2 text-[12.5px] text-ink outline-none">
              {CONTEXT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {s(`ctx.${k}`)}
                </option>
              ))}
            </select>
          </label>
          <Input label={s('ctxSource')} value={ctxSource} onChange={setCtxSource} testId="copilot-ctx-source" />
        </div>
        <textarea data-testid="copilot-ctx-text" value={ctxText} onChange={(e) => setCtxText(e.target.value)} placeholder={s('ctxPlaceholder')} rows={3} className="mt-2 w-full resize-y rounded-xl bg-[#f5f5f7] p-2 text-[12.5px] outline-none focus:ring-2 focus:ring-[#0071e3]/30" />
        <Btn disabled={!ctxText.trim()} onClick={() => void addCtx()} testId="copilot-ctx-add">
          {s('ctxAdd')}
        </Btn>
      </Card>

      <Card>
        <button type="button" onClick={() => setShowJd((x) => !x)} className="text-[12px] font-medium text-[#0071e3] hover:underline" data-testid="copilot-show-jd">
          {showJd ? s('hideJd') : s('showJd')}
        </button>
        {showJd && (
          <div className="mt-2 text-[12px] leading-relaxed">
            {details.length > 0 && <p className="mb-1 text-ink-3">{details.join(' · ')}</p>}
            <p className="max-h-72 overflow-auto rounded-xl bg-[#f5f5f7] p-2 whitespace-pre-wrap" data-testid="copilot-original-jd">
              {rec.jd}
            </p>
          </div>
        )}
      </Card>
      <Card>
        {rec.chat.map((turn, i) => (
          <div key={i} className={cn('mb-2 rounded-xl p-2 text-[12.5px] leading-relaxed whitespace-pre-wrap', turn.role === 'user' ? 'bg-[#f5f5f7]' : 'bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.06)]')} data-testid={`copilot-turn-${turn.role}`}>
            <p className="mb-0.5 text-[11px] font-medium text-ink-3">{turn.role === 'user' ? s('you') : s('copilot')}</p>
            {turn.text}
          </div>
        ))}
        <div className="flex items-end gap-2">
          <textarea data-testid="copilot-question" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={s('ask')} rows={2} disabled={asking} className="min-w-0 flex-1 resize-y rounded-xl bg-[#f5f5f7] p-2 text-[12.5px] outline-none focus:ring-2 focus:ring-[#0071e3]/30" />
          <Btn primary disabled={asking || !question.trim()} onClick={() => void ask()} testId="copilot-ask">
            {asking ? s('asking') : s('send')}
          </Btn>
        </div>
      </Card>
      {error && (
        <p className="px-1 text-[12.5px] text-[#a2524b]" data-testid="copilot-record-error">
          {error}
        </p>
      )}
    </>
  )
}

/** Verdict and score changes are computed here; the listed reasons come from the reassessment. */
function ChangesCard({ s, prev, cur, context }: { s: T; prev: AnalysisVersion; cur: AnalysisVersion; context: ContextItem[] }) {
  const a = prev.result
  const b = cur.result
  const delta = b.fitScore - a.fitScore
  const based = [...(cur.trigger?.contextIds ?? []).map((id) => `C${context.findIndex((c) => c.id === id) + 1}`).filter((x) => x !== 'C0'), ...(cur.trigger?.profileIncluded ? [s('updatedProfile')] : [])]
  return (
    <Card>
      <div data-testid="copilot-changes">
        <p className="text-[11.5px] font-medium tracking-wide text-ink-3 uppercase">{s('changesTitle')}</p>
        <p className="mt-1 text-[12.5px]">
          {a.recommendation === b.recommendation ? s('verdictSame', { v: s(`rec.${b.recommendation}`) }) : s('verdictChanged', { a: s(`rec.${a.recommendation}`), b: s(`rec.${b.recommendation}`) })}
          {' · '}
          {s('scoreChange', { a: a.fitScore, b: b.fitScore, d: delta > 0 ? `+${delta}` : String(delta) })}
        </p>
        {based.length > 0 && <p className="mt-0.5 text-[11.5px] text-ink-3">{s('basedOn', { list: based.join(', ') })}</p>}
        {cur.changes.length > 0 ? (
          <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[12.5px] leading-relaxed">
            {cur.changes.map((c, i) => (
              <li key={i}>
                {c.change} <span className="rounded-full bg-black/[0.05] px-1.5 py-px text-[10.5px] text-ink-3">{c.evidence}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-[12px] text-ink-3">{s('noChanges')}</p>
        )}
      </div>
    </Card>
  )
}

const fmtDate = (t: number, lang: Lang) => new Date(t).toLocaleString(lang === 'zh' ? 'zh-CN' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' })

function TabBtn({ active, onClick, children, testId }: { active: boolean; onClick: () => void; children: ReactNode; testId: string }) {
  return (
    <button type="button" onClick={onClick} data-testid={testId} className={cn('flex-1 rounded-full px-3 py-1.5', active ? 'bg-white text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]' : 'text-ink-2')}>
      {children}
    </button>
  )
}

function Result({ s, run }: { s: T; run: Pick<AnalysisVersion, 'provider' | 'model' | 'durationMs' | 'result'> }) {
  const r: CopilotAnalysis = run.result
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const verify = r.eligibility.filter((e) => e.status !== 'meets')
  return (
    <>
      {run.provider === 'mock' && <p className="rounded-xl bg-[#fbf1dc] px-3 py-2 text-[12px] font-semibold text-[#80601c]">{s('mock')}</p>}
      <Card>
        <div className="flex flex-wrap items-center gap-2" data-testid="copilot-result">
          <span className={cn('rounded-full px-2.5 py-1 text-[12.5px] font-semibold', REC_STYLE[r.recommendation])} data-testid="copilot-recommendation">
            {s(`rec.${r.recommendation}`)}
          </span>
          <span className="text-[13px] font-semibold" data-testid="copilot-score">
            {s('score')} {r.fitScore}/100
          </span>
          <span className="text-[12px] text-ink-3">
            {s(`band.${scoreBand(r.fitScore)}`)} · {s('confidence')} {s(`conf.${r.confidence}`)}
          </span>
        </div>
        <p className="mt-2 text-[13.5px] leading-relaxed text-ink">{r.oneLine}</p>
        {r.jdLimited && <p className="mt-1.5 text-[12px] text-[#80601c]">{s('jdLimited')}</p>}
        <List title={s('strengths')} items={r.strengths.slice(0, 3)} />
        <List title={s('gaps')} items={r.gaps.slice(0, 2)} />
        {verify.length > 0 && (
          <List
            title={s('verify')}
            items={verify.map((e) => `${s(e.status === 'fails' ? 'el.fails' : 'el.unknown')} · ${e.item}${e.verifyQuestion ? ` — ${e.verifyQuestion}` : ''}`)}
          />
        )}
        {r.draft.kind !== 'none' && r.draft.text.trim() && (
          <div className="mt-3 rounded-xl bg-[#f5f5f7] p-2">
            <div className="flex items-center justify-between">
              <p className="text-[11.5px] font-medium text-ink-3">{s('draft')}</p>
              <button
                type="button"
                className="text-[12px] font-medium text-[#0071e3] hover:underline"
                onClick={() => void navigator.clipboard.writeText(r.draft.text).then(() => setCopied(true), () => setCopied(false))}
              >
                {copied ? s('copied') : s('copy')}
              </button>
            </div>
            <p className="mt-1 text-[12.5px] leading-relaxed whitespace-pre-wrap">{r.draft.text}</p>
          </div>
        )}
        <button type="button" onClick={() => setOpen((v) => !v)} className="mt-3 text-[12px] font-medium text-[#0071e3] hover:underline" data-testid="copilot-evidence">
          {open ? s('hideEvidence') : s('showEvidence')}
        </button>
        {open && (
          <div className="mt-2 space-y-3 text-[12px] leading-relaxed">
            <p className="text-ink-2">{r.scoreBasis}</p>
            <Section title={s('extracted')}>
              <p>{[r.extracted.company, r.extracted.role, r.extracted.location].filter(Boolean).join(' · ') || '—'}</p>
            </Section>
            <Section title={s('eligibility')}>
              {r.eligibility.map((e, i) => (
                <p key={i}>
                  <b>{s(`el.${e.status}`)}</b> · {e.item} <Src s={s} v={e.source} />
                  {e.verifyQuestion && <span className="block text-ink-3">→ {e.verifyQuestion}</span>}
                </p>
              ))}
            </Section>
            <Section title={s('requirements')}>
              {r.requirements.map((q, i) => (
                <p key={i}>
                  <b>{s(`m.${q.match}`)}</b> · {q.requirement} <Src s={s} v={q.source} />
                  <span className="block text-ink-3">{q.evidence}</span>
                </p>
              ))}
            </Section>
            <Section title={s('opportunity')}>
              <p><b>{s('growth')}</b> {r.opportunity.growth}</p>
              <p><b>{s('pay')}</b> {r.opportunity.compensation}</p>
              <p><b>{s('brand')}</b> {r.opportunity.brand}</p>
              <p><b>{s('lifestyle')}</b> {r.opportunity.lifestyle}</p>
              <p><b>{s('decisive')}</b> {r.opportunity.decisiveUnknown}</p>
            </Section>
            {r.unknowns.length > 0 && <List title={s('unknowns')} items={r.unknowns} />}
          </div>
        )}
        <p className="mt-3 border-t border-black/[0.06] pt-2 text-[11px] text-ink-3" data-testid="copilot-footer">
          {s('notSaved')}
          <br />
          {run.provider === 'mock' ? s('mock') : s('via', { model: run.model, s: Math.round(run.durationMs / 1000) })}
        </p>
      </Card>
    </>
  )
}

function Src({ s, v }: { s: (k: Key) => string; v: 'jd' | 'profile' | 'context' | 'inferred' | 'unverified' }) {
  return <span className="rounded-full bg-black/[0.05] px-1.5 py-px text-[10.5px] text-ink-3">{s(`src.${v}`)}</span>
}

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null
  return (
    <div className="mt-2.5">
      <p className="text-[11.5px] font-medium tracking-wide text-ink-3 uppercase">{title}</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[12.5px] leading-relaxed">
        {items.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-0.5 text-[11.5px] font-medium tracking-wide text-ink-3 uppercase">{title}</p>
      <div className="space-y-1">{children}</div>
    </div>
  )
}

function Card({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl bg-white p-3 shadow-[0_0_0_1px_rgba(0,0,0,0.05)]">{children}</div>
}

function Btn({ children, onClick, primary, disabled, testId }: { children: ReactNode; onClick: () => void; primary?: boolean; disabled?: boolean; testId?: string }) {
  return (
    <button type="button" data-testid={testId} disabled={disabled} onClick={onClick} className={cn('inline-flex h-8 shrink-0 items-center rounded-full px-3 text-[12.5px] font-medium disabled:opacity-40', primary ? 'bg-ink text-white' : 'bg-white text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.1)]')}>
      {children}
    </button>
  )
}

function Input({ label, value, onChange, disabled, testId }: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean; testId?: string }) {
  return (
    <label className="block text-[11.5px] text-ink-3">
      {label}
      <input value={value} disabled={disabled} data-testid={testId} onChange={(e) => onChange(e.target.value)} className="mt-0.5 h-8 w-full rounded-lg bg-[#f5f5f7] px-2 text-[12.5px] text-ink outline-none focus:ring-2 focus:ring-[#0071e3]/30" />
    </label>
  )
}
