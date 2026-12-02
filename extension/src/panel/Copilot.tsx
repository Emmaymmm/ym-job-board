// Career Copilot (v1.0 PoC): paste a JD once → Analyse → the judgement shows here,
// then follow-up questions. Nothing here writes to the Job Board or queues an action.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { profileText, scoreBand, type ChatTurn, type CopilotAnalysis, type CopilotAnalyzeResponse, type CopilotMeta, type CopilotStatus, type Recommendation } from '../../../src/lib/copilot'
import type { AutofillProfile, Lang } from '../../../src/shared/autofill'
import type { CopilotClient } from './copilotApi'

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
    notSaved: 'Analysis only — nothing was saved to your Job Board.',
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
    notSaved: '仅分析——没有写入 Job Board。',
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

const EMPTY_META: CopilotMeta = { company: '', role: '', location: '', source: '', link: '' }
const REC_STYLE: Record<Recommendation, string> = {
  apply_first: 'bg-[#e3f3e6] text-[#2f6b3a]',
  worth_applying: 'bg-[#e6f0fb] text-[#285a8c]',
  confirm_first: 'bg-[#fbf1dc] text-[#80601c]',
  skip: 'bg-[#f6e4e2] text-[#8c3f37]',
}

export function CopilotView({ client, profile, uiLang, onClose }: { client: CopilotClient; profile: AutofillProfile | null; uiLang: Lang; onClose: () => void }) {
  const s = (k: Key, vars?: Record<string, string | number>) => {
    let out: string = S[uiLang][k] ?? S.en[k]
    if (vars) for (const [n, v] of Object.entries(vars)) out = out.replaceAll(`{${n}}`, String(v))
    return out
  }
  const [status, setStatus] = useState<CopilotStatus | null | undefined>(undefined)
  const [jd, setJd] = useState('')
  const [meta, setMeta] = useState<CopilotMeta>(EMPTY_META)
  const [showDetails, setShowDetails] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [hint, setHint] = useState('')
  const [run, setRun] = useState<CopilotAnalyzeResponse | null>(null)
  const [submitted, setSubmitted] = useState<{ jd: string; meta: CopilotMeta; profile: string; language: Lang } | null>(null)
  const [chat, setChat] = useState<ChatTurn[]>([])
  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)
  // The analysis a response belongs to; late responses for another one are dropped.
  const current = useRef('')

  useEffect(() => {
    void client.status().then(setStatus)
  }, [client])

  const statusKey: Key = status === undefined ? 'st.other' : status === null ? 'st.unavailable' : status.ready ? 'st.ready' : (`st.${status.code}` as Key) in S.en ? (`st.${status.code}` as Key) : 'st.other'

  const analyse = async () => {
    setHint('')
    if (!jd.trim()) return setHint(s('empty'))
    const id = crypto.randomUUID()
    current.current = id
    const req = { jd, meta, profile: profileText(profile), language: uiLang }
    setBusy(true)
    setError('')
    try {
      const res = await client.analyze({ requestId: id, ...req })
      if (current.current !== id || res.requestId !== id) return
      setRun(res)
      setSubmitted(req)
      setChat([])
    } catch (e) {
      if (current.current === id) setError(e instanceof Error ? e.message : String(e))
    } finally {
      if (current.current === id) setBusy(false)
    }
  }

  const ask = async () => {
    if (!run || !submitted || !question.trim() || asking) return
    const analysisId = current.current
    const q = question.trim()
    const id = crypto.randomUUID()
    setAsking(true)
    setError('')
    try {
      const res = await client.chat({ requestId: id, ...submitted, analysis: run.result, history: chat, question: q })
      if (current.current !== analysisId || res.requestId !== id) return
      setChat((c) => [...c, { role: 'user', text: q }, { role: 'assistant', text: res.reply }])
      setQuestion('')
    } catch (e) {
      if (current.current === analysisId) setError(e instanceof Error ? e.message : String(e))
    } finally {
      setAsking(false)
    }
  }

  const reset = () => {
    current.current = ''
    setJd('')
    setMeta(EMPTY_META)
    setRun(null)
    setSubmitted(null)
    setChat([])
    setError('')
    setHint('')
    setBusy(false)
  }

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
        {run && (
          <button type="button" onClick={reset} className="rounded-full px-2 py-1 text-[12px] text-ink-2 hover:bg-black/[0.05]">
            {s('newAnalysis')}
          </button>
        )}
        <button type="button" onClick={onClose} className="rounded-full px-2 py-1 text-[12px] text-ink-2 hover:bg-black/[0.05]">
          {s('back')}
        </button>
      </header>

      {!run && (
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
                <Input key={k} label={s(k)} value={meta[k]} onChange={(v) => setMeta((m) => ({ ...m, [k]: v }))} />
              ))}
              <div className="col-span-2">
                <Input label={s('link')} value={meta.link} onChange={(v) => setMeta((m) => ({ ...m, link: v }))} />
              </div>
            </div>
          )}
          <p className="mt-2 text-[11.5px] leading-relaxed text-ink-3">{profile ? s('profileUsed', { n: profile.facts.length }) : s('noProfile')}</p>
          <div className="mt-2 flex items-center gap-2">
            <Btn primary disabled={busy} onClick={() => void analyse()} testId="copilot-analyse">
              {error ? s('retry') : s('analyse')}
            </Btn>
            {busy && <span className="text-[12px] text-ink-3">{s('analysing')}</span>}
          </div>
          {hint && <p className="mt-2 text-[12.5px] text-[#a2524b]">{hint}</p>}
        </Card>
      )}

      {error && (
        <p className="text-[12.5px] text-[#a2524b]" data-testid="copilot-error">
          {error}
        </p>
      )}

      {run && <Result s={s} run={run} />}

      {run && (
        <Card>
          {chat.map((turn, i) => (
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
      )}
    </div>
  )
}

function Result({ s, run }: { s: (k: Key, vars?: Record<string, string | number>) => string; run: CopilotAnalyzeResponse }) {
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

function Src({ s, v }: { s: (k: Key) => string; v: 'jd' | 'profile' | 'inferred' | 'unverified' }) {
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

function Input({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block text-[11.5px] text-ink-3">
      {label}
      <input value={value} onChange={(e) => onChange(e.target.value)} className="mt-0.5 h-8 w-full rounded-lg bg-[#f5f5f7] px-2 text-[12.5px] text-ink outline-none focus:ring-2 focus:ring-[#0071e3]/30" />
    </label>
  )
}
