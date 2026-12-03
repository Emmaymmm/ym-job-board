import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { AutofillApplication, AutofillProfile, Lang, Market, PendingAction } from '../../../src/shared/autofill'
import { matchApplication, urlKey, type MatchResult } from '../core/match'
import type { Confidence, FieldView, PageSnapshot } from '../core/types'
import type { AiClient, AiMode, ExtState, ExtStore, PageTransport, Settings } from './api'
import { CopilotView } from './Copilot'
import type { CopilotClient } from './copilotApi'
import type { CopilotStore } from './copilotStore'
import { translator, type PanelKey, type PanelT } from './i18n'

const NO_LINKS: Record<string, string> = {}
const cn = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ')
const newId = () => crypto.randomUUID()

interface Draft {
  text: string
  points: string[]
  needsUserInput: string[]
}

const GROUPS: Confidence[] = ['confirmed', 'review', 'needs_input', 'manual', 'optional', 'open', 'file']
/** Fields whose correction is a fact about you (not wording) → may propose a saved-data update. */
const FACTUAL = new Set(['first_name', 'last_name', 'preferred_name', 'email', 'phone', 'phone_code', 'city', 'country', 'address', 'linkedin', 'website', 'portfolio', 'github', 'school', 'degree', 'major', 'edu_start', 'edu_end', 'company', 'title', 'exp_start', 'exp_end', 'years_exp', 'notice', 'start_date', 'relocation', 'salary', 'visa', 'work_auth'])
const normalize = (s: string) => s.toLowerCase().replace(/[\s.,;:'"()\-_/+]+/g, '')
const OPEN_NOTES: Array<[RegExp, string]> = [
  [/company|organi[sz]ation|join us|公司/i, 'why_company'],
  [/role|position|job|岗位|职位/i, 'why_role'],
  [/motivat|interest|passion|动机/i, 'motivation'],
]

function inferMarket(app: AutofillApplication | undefined, location: string): { market: Market; known: boolean } {
  if (app) return { market: app.market, known: true }
  if (/malaysia|kuala lumpur|penang|johor|selangor|cyberjaya|马来/i.test(location)) return { market: 'my', known: true }
  if (/china|beijing|shanghai|shenzhen|hangzhou|guangzhou|中国|北京|上海|深圳|杭州|广州/i.test(location)) return { market: 'cn', known: true }
  return { market: 'my', known: false }
}

export function Panel({ transport, store, ai, copilot }: { transport: PageTransport; store: ExtStore; ai: AiClient; copilot?: { client: CopilotClient; store: CopilotStore } }) {
  const [st, setSt] = useState<ExtState | null>(null)
  const [snap, setSnap] = useState<PageSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [perm, setPerm] = useState<{ origin: string; granted: boolean } | null>(null)
  const [aiMode, setAiMode] = useState<AiMode>('unavailable')
  const [langOverride, setLangOverride] = useState<Lang | null>(null)
  const [marketOverride, setMarketOverride] = useState<Market | null>(null)
  const [chosenApp, setChosenApp] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [drafting, setDrafting] = useState<string[]>([])
  const [view, setView] = useState<'main' | 'review' | 'settings' | 'copilot'>('main')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    void store.get().then(setSt)
    return store.subscribe(setSt)
  }, [store])
  useEffect(() => {
    void ai.status().then(setAiMode)
  }, [ai, st?.settings.appUrl])

  const profile = st?.profile ?? null
  const settings = st?.settings
  // No explicit choice and no synced profile → follow the browser's language.
  const uiLang: Lang = settings?.language && settings.language !== 'auto' ? settings.language : (profile?.appLanguage ?? (navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en'))
  const t = translator(uiLang)

  const links = st?.links ?? NO_LINKS
  // Which application is this page?
  const match: MatchResult = useMemo(() => {
    if (!snap || !profile) return { kind: 'none' }
    if (chosenApp === 'none') return { kind: 'none' }
    // "Change": pick from the tracker (same company first).
    if (chosenApp === '') {
      const co = snap.job.company.toLowerCase()
      const list = [...profile.applications].sort((a, b) => Number(b.company.toLowerCase() === co) - Number(a.company.toLowerCase() === co))
      return { kind: 'ambiguous', candidates: list.slice(0, 12) }
    }
    if (chosenApp) {
      const app = profile.applications.find((a) => a.id === chosenApp)
      if (app) return { kind: 'linked', application: app, by: 'saved' }
    }
    return matchApplication(profile.applications, snap.job, links)
  }, [snap, profile, chosenApp, links])
  const app = match.kind === 'linked' ? match.application : undefined

  const formLang: Lang | null = snap && snap.fields.length ? (snap.fields.filter((f) => /[一-鿿]/.test(f.label)).length > snap.fields.length / 3 ? 'zh' : 'en') : null
  const { market: inferredMarket } = inferMarket(app, snap?.job.location ?? '')
  const market = marketOverride ?? inferredMarket
  const [language, langSource]: [Lang, PanelKey] = langOverride
    ? [langOverride, 'lang.from.setting']
    : settings?.language && settings.language !== 'auto'
      ? [settings.language, 'lang.from.setting']
      : app?.language
        ? [app.language, 'lang.from.application']
        : formLang
          ? [formLang, 'lang.from.form']
          : [market === 'my' ? 'en' : uiLang, 'lang.from.market']

  const appId = app?.id ?? ''

  // Configure the page whenever the profile or context changes.
  useEffect(() => {
    let live = true
    void (async () => {
      const p = await transport.sitePermission()
      if (!live) return
      setPerm(p)
      if (p && !p.granted) {
        setLoading(false)
        return
      }
      const s = await transport.configure(profile, { applicationId: appId, language, market })
      if (live) {
        setSnap(s)
        setLoading(false)
      }
    })()
    return () => {
      live = false
    }
  }, [transport, profile, appId, language, market])
  useEffect(() => transport.subscribe(setSnap), [transport])

  // A lightweight session record: field states only (no values, no DOM).
  useEffect(() => {
    if (!snap || !snap.hasForm) return
    const key = urlKey(snap.url)
    void store.update((s) => {
      const prev = s.sessions[key]
      const sessions = { ...s.sessions, [key]: { id: prev?.id ?? newId(), applicationId: app?.id ?? '', url: snap.url, atsType: snap.adapter, detectedFields: snap.fields.length, fieldStates: Object.fromEntries(snap.fields.map((f) => [f.id, f.state])), startedAt: prev?.startedAt ?? Date.now(), updatedAt: Date.now() } }
      const recent = Object.entries(sessions).sort((a, b) => b[1].updatedAt - a[1].updatedAt).slice(0, 30)
      return { ...s, sessions: Object.fromEntries(recent) }
    })
  }, [snap, app?.id, store])

  const refresh = useCallback(async () => setSnap(await transport.rescan()), [transport])
  const queue = useCallback((a: PendingAction, patch: (s: ExtState) => ExtState = (s) => s) => store.update((s) => patch({ ...s, pendingActions: [...s.pendingActions, a] })), [store])
  const run = async (fn: () => Promise<unknown>) => {
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(t('error', { msg: e instanceof Error ? e.message : String(e) }))
    }
  }

  // Career Copilot works on any page (JD pasted by hand) and never queues Board actions.
  if (view === 'copilot' && copilot && st) return <CopilotView client={copilot.client} store={copilot.store} profile={st.profile} uiLang={uiLang} onLang={(l) => void store.update((x) => ({ ...x, settings: { ...x.settings, language: l } })).then(setSt)} onClose={() => setView('main')} />
  if (!st || loading) return <Shell t={t} aiMode={aiMode} snap={null} onSettings={() => setView('settings')} onCopilot={copilot ? () => setView('copilot') : undefined}><p className="text-[13px] text-ink-3">…</p></Shell>
  if (view === 'settings') return <SettingsView t={t} settings={st.settings} onChange={(s) => void store.update((x) => ({ ...x, settings: s }))} onClose={() => setView('main')} />

  if (perm && !perm.granted)
    return (
      <Shell t={t} aiMode={aiMode} snap={null} onSettings={() => setView('settings')} onCopilot={copilot ? () => setView('copilot') : undefined}>
        <Card>
          <p className="text-[14px] font-semibold text-ink">{t('permTitle')}</p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">{t('permBody', { origin: perm.origin })}</p>
          <Btn primary className="mt-3" onClick={() => void run(async () => (await transport.requestSitePermission()) && setPerm({ ...perm, granted: true }))}>
            {t('permAllow')}
          </Btn>
        </Card>
      </Shell>
    )

  const fields = snap?.fields ?? []
  const by = (c: Confidence) => fields.filter((f) => f.confidence === c)
  const fillable = fields.filter((f) => f.confidence === 'confirmed' && f.suggestion && f.state === 'suggested' && !f.value.trim())

  return (
    <Shell t={t} aiMode={aiMode} snap={snap} onSettings={() => setView('settings')} onCopilot={copilot ? () => setView('copilot') : undefined}>
      {!profile && (
        <Card>
          <p className="text-[13px] leading-relaxed text-ink-2">{t('noProfile')}</p>
          <a className="mt-2 inline-block text-[13px] font-medium text-[#0071e3]" href={st.settings.appUrl} target="_blank" rel="noreferrer">
            {t('openWorkspace')}
          </a>
        </Card>
      )}

      {!snap || !snap.hasForm ? (
        <>
          <Card>
            {/* A known platform between steps (e.g. Workday's Review page) is not "no form". */}
            <p className="text-[13.5px] text-ink">{snap && snap.adapter !== 'generic' && snap.step ? t('noFieldsStep', { step: snap.step }) : t('noForm')}</p>
            <Btn className="mt-2" onClick={() => void run(refresh)}>
              {t('rescan')}
            </Btn>
          </Card>
          {snap && snap.adapter !== 'generic' && snap.step && app && <SubmittedCard t={t} app={app} onMark={() => void queue({ id: newId(), at: Date.now(), kind: 'mark_applied', applicationId: app.id }, (x) => (x.profile ? { ...x, profile: { ...x.profile, applications: x.profile.applications.map((a) => (a.id === app.id ? { ...a, status: 'applied' } : a)) } } : x))} />}
        </>
      ) : view === 'review' ? (
        <ReviewView t={t} snap={snap} drafts={drafts} onClose={() => setView('main')} />
      ) : (
        <>
          <JobCard t={t} snap={snap} match={match} profile={profile} st={st} onChoose={setChosenApp} queue={queue} store={store} />

          <Card>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[12.5px]">
              <span className="text-ink-2">{t('language')}</span>
              <Seg value={language} options={[['en', 'English'], ['zh', '中文']]} onChange={(v) => setLangOverride(v as Lang)} />
              <span className="text-ink-3">{t(langSource)}</span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-[12.5px]">
              <span className="text-ink-2">{t('market')}</span>
              <Seg value={market} options={[['my', t('market.my')], ['cn', t('market.cn')]]} onChange={(v) => setMarketOverride(v as Market)} />
            </div>
            {profile && (
              <p className="mt-2 text-[11.5px] leading-relaxed text-ink-3">
                {t('privacy', { fields: Object.values(profile.personal).filter((v) => v.trim()).length + profile.education.length + profile.experiences.length, answers: profile.applicationAnswers.length, resumes: profile.resumeReferences.length, when: new Date(st.syncedAt || profile.generatedAt).toLocaleString(uiLang === 'zh' ? 'zh-CN' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' }) })}
              </p>
            )}
          </Card>

          <div className="flex flex-wrap items-center gap-2">
            <Btn primary disabled={!fillable.length} onClick={() => void run(async () => setNotice(t('filled', { n: await transport.fillConfirmed() })))}>
              {t('fillConfirmed', { n: fillable.length })}
            </Btn>
            <Btn onClick={() => void run(refresh)}>{t('rescan')}</Btn>
            <Btn onClick={() => setView('review')}>{t('review')}</Btn>
          </div>
          <p className="text-[12px] text-ink-3">
            {t('detected', { n: fields.length })}
            {snap.step && ` · ${t('step', { step: snap.step })}`}
          </p>
          {notice && <p className="text-[12.5px] text-ink-2">{notice}</p>}
          {error && <p className="text-[12.5px] text-[#a2524b]">{error}</p>}

          {GROUPS.map((g) => {
            const list = by(g)
            if (!list.length) return null
            return (
              <section key={g}>
                <h3 className="mb-1.5 px-1 text-[11.5px] font-medium tracking-wide text-ink-3 uppercase">
                  {t(`group.${g}` as PanelKey)} · {list.length}
                </h3>
                <div className="overflow-hidden rounded-2xl bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.05)]">
                  {g === 'open' && <OpenHeader t={t} aiMode={aiMode} count={list.length} busy={drafting.length > 0} onDraftAll={() => void draftOpen(list)} />}
                  {list.map((f) =>
                    g === 'open' ? (
                      <OpenField key={f.id} t={t} f={f} draft={drafts[f.id]} busy={drafting.includes(f.id)} aiMode={aiMode} notes={savedNotes(f)} onDraft={() => void draftOpen([f])} onDismiss={() => setDrafts((d) => omit(d, f.id))} onInsert={(v) => void run(async () => (await transport.insert(f.id, v), refresh()))} onReveal={() => void transport.reveal(f.id)} onSave={() => saveMaterial(f)} canSave={!!app} />
                    ) : g === 'file' ? (
                      <FileRow key={f.id} t={t} f={f} onReveal={() => void transport.reveal(f.id)} />
                    ) : (
                      <FieldRow key={f.id} t={t} f={f} showConfidence={st.settings.showConfidence} phoneCode={profile?.personal.phoneCountryCode ?? ''} onInsert={(v) => void run(async () => (await transport.insert(f.id, v), refresh()))} onSkip={() => void run(async () => (await transport.skip(f.id), refresh()))} onReset={() => void run(async () => (await transport.reset(f.id), refresh()))} onReveal={() => void transport.reveal(f.id)} onPropose={(a) => void queue(a)} />
                    ),
                  )}
                </div>
              </section>
            )
          })}

          {fields.some((f) => f.key === 'resume') && <ResumeCard t={t} profile={profile} app={app} language={language} settings={st.settings} file={fields.find((f) => f.key === 'resume')!} onReveal={(id) => void transport.reveal(id)} />}

          <Checklist t={t} fields={fields} />
          <SubmittedCard t={t} app={app} onMark={() => app && void queue({ id: newId(), at: Date.now(), kind: 'mark_applied', applicationId: app.id }, (s) => (s.profile ? { ...s, profile: { ...s.profile, applications: s.profile.applications.map((a) => (a.id === app.id ? { ...a, status: 'applied' } : a)) } } : s))} />
        </>
      )}
    </Shell>
  )

  function savedNotes(f: FieldView): string {
    if (!profile) return ''
    const key = OPEN_NOTES.find(([re]) => re.test(f.label))?.[1]
    const a = key ? profile.applicationAnswers.find((x) => x.key === key) : undefined
    return a?.values[market] || a?.values.any || ''
  }

  async function draftOpen(list: FieldView[]) {
    if (!profile || aiMode !== 'connected') return
    setDrafting(list.map((f) => f.id))
    await run(async () => {
      const job = { company: app?.company || snap?.job.company || '', role: app?.role || snap?.job.title || '', jd: app?.jd || snap?.job.jd || '' }
      const context = `${list.map((f) => f.label).join(' ')} ${job.role} ${job.jd}`.toLowerCase()
      const score = (s: string) => s.toLowerCase().split(/\W+/).filter((w) => w.length > 3 && context.includes(w)).length
      // Minimal context: the questions, this job, and only the most relevant confirmed facts and stories.
      const r = await ai.draft({
        language,
        job,
        questions: list.map((f) => ({ id: f.id, question: f.label, maxLength: f.maxLength })),
        facts: [...profile.facts].sort((a, b) => score(`${b.subject} ${b.text}`) - score(`${a.subject} ${a.text}`)).slice(0, 12).map((x) => `(${x.category}${x.subject ? ` · ${x.subject}` : ''}) ${x.text}`),
        stories: [...profile.stories].sort((a, b) => score(`${b.title} ${b.summary}`) - score(`${a.title} ${a.summary}`)).slice(0, 4).map((s) => `${s.title} — ${s.summary}`),
        savedAnswers: list.map(savedNotes).filter(Boolean),
      })
      setDrafts((d) => ({ ...d, ...Object.fromEntries(r.answers.filter((a) => list.some((f) => f.id === a.id)).map((a) => [a.id, { text: a.text, points: a.points, needsUserInput: a.needsUserInput }])) }))
    })
    setDrafting([])
  }

  function saveMaterial(f: FieldView) {
    if (!app) return
    void queue({ id: newId(), at: Date.now(), kind: 'save_material', applicationId: app.id, question: f.label, content: f.value, language, engine: drafts[f.id] ? 'ai' : 'manual' })
    setNotice(t('materialSaved'))
  }
}

const omit = <T,>(o: Record<string, T>, k: string) => Object.fromEntries(Object.entries(o).filter(([x]) => x !== k))

function Shell({ t, aiMode, snap, onSettings, onCopilot, children }: { t: PanelT; aiMode: AiMode; snap: PageSnapshot | null; onSettings: () => void; onCopilot?: () => void; children: ReactNode }) {
  const ats = snap?.hasForm ? (snap.adapter === 'generic' ? t('mode.generic') : snap.adapter[0].toUpperCase() + snap.adapter.slice(1)) : ''
  return (
    <div className="flex min-h-dvh flex-col gap-3 bg-[#f5f5f7] p-3 text-ink">
      <header className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-[15px] font-semibold tracking-[-0.01em]">{t('title')}</h1>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11.5px] text-ink-3">
            {ats && <span className="rounded-full bg-black/[0.06] px-2 py-0.5 font-medium text-ink-2">{ats}</span>}
            <span className="inline-flex items-center gap-1">
              <span className={cn('size-1.5 rounded-full', aiMode === 'connected' ? 'bg-ink' : 'bg-ink-3/50')} />
              {t(`ai.${aiMode}` as PanelKey)}
            </span>
          </p>
        </div>
        {onCopilot && (
          <button type="button" onClick={onCopilot} data-testid="open-copilot" className="rounded-full bg-ink px-2.5 py-1 text-[12px] font-medium text-white">
            {t('copilot')}
          </button>
        )}
        <button type="button" onClick={onSettings} className="rounded-full px-2 py-1 text-[12px] text-ink-2 hover:bg-black/[0.05]">
          {t('settings')}
        </button>
      </header>
      {children}
    </div>
  )
}

function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('rounded-2xl bg-white p-3 shadow-[0_0_0_1px_rgba(0,0,0,0.05)]', className)}>{children}</div>
}

function Btn({ children, onClick, primary, disabled, className }: { children: ReactNode; onClick: () => void; primary?: boolean; disabled?: boolean; className?: string }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={cn('inline-flex h-8 items-center rounded-full px-3 text-[12.5px] font-medium disabled:opacity-40', primary ? 'bg-ink text-white' : 'bg-white text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.1)]', className)}>
      {children}
    </button>
  )
}

function Link({ children, onClick, className }: { children: ReactNode; onClick: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} className={cn('text-[12px] font-medium text-[#0071e3] hover:underline', className)}>
      {children}
    </button>
  )
}

function Seg({ value, options, onChange }: { value: string; options: Array<[string, string]>; onChange: (v: string) => void }) {
  return (
    <span className="inline-flex rounded-lg bg-black/[0.055] p-0.5">
      {options.map(([v, label]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)} className={cn('rounded-md px-2 py-0.5 text-[12px] font-medium', v === value ? 'bg-white text-ink shadow-sm' : 'text-ink-2')}>
          {label}
        </button>
      ))}
    </span>
  )
}

const BADGE: Record<Confidence, string> = {
  confirmed: 'bg-ink text-white',
  review: 'bg-black/[0.07] text-ink',
  needs_input: 'bg-white text-ink ring-1 ring-black/15',
  manual: 'bg-white text-ink ring-1 ring-ink/40',
  optional: 'bg-black/[0.04] text-ink-3',
  open: 'bg-black/[0.07] text-ink',
  file: 'bg-black/[0.04] text-ink-2',
}

function FieldRow({ t, f, showConfidence, phoneCode, onInsert, onSkip, onReset, onReveal, onPropose }: { t: PanelT; f: FieldView; showConfidence: boolean; phoneCode: string; onInsert: (v: string) => void; onSkip: () => void; onReset: () => void; onReveal: () => void; onPropose: (a: PendingAction) => void }) {
  const [editing, setEditing] = useState<string | null>(null)
  const [proposal, setProposal] = useState<'open' | 'sent' | 'ignored'>('open')
  const s = f.suggestion
  const done = f.state === 'inserted' || f.state === 'edited' || f.state === 'skipped'
  const display = (v: string) => f.options.find((o) => o.value === v)?.label ?? v
  // A factual correction (not formatting) → offer a saved-data update, confirmed again in the app.
  const corrected = f.state === 'edited' && s?.ref && FACTUAL.has(f.key) && f.value.trim() && normalize(display(f.value)) !== normalize(s.display)
  return (
    <div className="border-b border-black/[0.05] px-3 py-2.5 last:border-0">
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 text-[13px] leading-snug break-words text-ink">
          {f.label || '—'}
          {f.required && <span className="text-ink-3"> *</span>}
        </p>
        {showConfidence && <span className={cn('shrink-0 rounded-full px-1.5 py-0.5 text-[10.5px] font-medium', BADGE[f.confidence])}>{t(`conf.${f.confidence}` as PanelKey)}</span>}
      </div>
      {s && (
        <p className="mt-1 text-[12.5px] break-words text-ink-2">
          <span className="text-ink">{s.display}</span>
          <span className="text-ink-3">
            {' '}
            · {t('source')}: {s.sourceDetail}
          </span>
        </p>
      )}
      {f.note && <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-3">{f.note}</p>}
      {done && <p className="mt-1 text-[11.5px] font-medium text-ink-2">{t(`state.${f.state}` as PanelKey)}</p>}
      {editing !== null ? (
        <div className="mt-2 flex gap-2">
          {f.options.length ? (
            <select value={editing} onChange={(e) => setEditing(e.target.value)} className="min-w-0 flex-1 rounded-lg bg-[#f5f5f7] px-2 py-1 text-[12.5px]">
              <option value="">{t('chooseOption')}</option>
              {f.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          ) : (
            <input value={editing} onChange={(e) => setEditing(e.target.value)} className="min-w-0 flex-1 rounded-lg bg-[#f5f5f7] px-2 py-1 text-[12.5px] focus:outline-none" />
          )}
          <Btn
            primary
            disabled={!editing}
            onClick={() => {
              onInsert(editing)
              setEditing(null)
            }}
          >
            {t('insert')}
          </Btn>
        </div>
      ) : (
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
          {/* Manual / optional fields: never inserted for you; legal answers only through explicit Insert. */}
          {s && f.state !== 'inserted' && f.confidence !== 'optional' && f.kind !== 'combobox' && <Link onClick={() => onInsert(s.value)}>{t('insert')}</Link>}
          {f.confidence !== 'optional' && f.confidence !== 'manual' && f.kind !== 'combobox' && <Link onClick={() => setEditing(s?.value ?? f.value)}>{t('edit')}</Link>}
          {f.state !== 'skipped' && <Link onClick={onSkip}>{t('skip')}</Link>}
          {f.state === 'edited' && <Link onClick={onReset}>{t('reset')}</Link>}
          <Link onClick={onReveal}>{t('show')}</Link>
        </div>
      )}
      {corrected && proposal !== 'ignored' && (
        <div className="mt-2 rounded-xl bg-[#f5f5f7] p-2.5">
          {proposal === 'sent' ? (
            <p className="text-[12px] text-ink-2">{t('correction.sent')}</p>
          ) : (
            <>
              <p className="text-[12px] font-medium text-ink">{t('correction', { what: t(s!.ref!.startsWith('answer:') ? 'what.answer' : 'what.profile') })}</p>
              <p className="mt-0.5 text-[12px] text-ink-2">
                {t('correction.current')}: {s!.display}
              </p>
              <p className="text-[12px] text-ink-2">
                {t('correction.new')}: {display(f.value)}
              </p>
              <div className="mt-1.5 flex gap-3">
                <Link
                  onClick={() => {
                    const ref = s!.ref!
                    // Phone numbers are saved without the country code.
                    const strip = (v: string) => (ref === 'personal.phoneNumber' && phoneCode && v.startsWith(phoneCode) ? v.slice(phoneCode.length).trim() : v)
                    const base = { id: newId(), at: Date.now(), label: f.label, from: strip(s!.display), to: strip(display(f.value)) }
                    if (ref.startsWith('answer:')) {
                      const [, key, mk] = ref.split(':')
                      onPropose({ ...base, kind: 'answer_update', key, market: mk as Market | 'any' })
                    } else onPropose({ ...base, kind: 'profile_update', field: ref })
                    setProposal('sent')
                  }}
                >
                  {t('correction.review')}
                </Link>
                <button type="button" onClick={() => setProposal('ignored')} className="text-[12px] font-medium text-ink-3">
                  {t('correction.ignore')}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function OpenHeader({ t, aiMode, count, busy, onDraftAll }: { t: PanelT; aiMode: AiMode; count: number; busy: boolean; onDraftAll: () => void }) {
  return (
    <div className="border-b border-black/[0.05] px-3 py-2">
      {aiMode === 'connected' ? (
        <Btn onClick={onDraftAll} disabled={busy}>
          {busy ? t('drafting') : t('draftAll', { n: count })}
        </Btn>
      ) : (
        <p className="text-[12px] leading-relaxed text-ink-3">{t(aiMode === 'demo' ? 'open.demo' : 'open.unavailable')}</p>
      )}
    </div>
  )
}

function OpenField({ t, f, draft, busy, aiMode, notes, onDraft, onDismiss, onInsert, onReveal, onSave, canSave }: { t: PanelT; f: FieldView; draft?: Draft; busy: boolean; aiMode: AiMode; notes: string; onDraft: () => void; onDismiss: () => void; onInsert: (v: string) => void; onReveal: () => void; onSave: () => void; canSave: boolean }) {
  const [text, setText] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const value = text ?? draft?.text ?? ''
  return (
    <div className="border-b border-black/[0.05] px-3 py-2.5 last:border-0">
      <p className="text-[13px] leading-snug break-words text-ink">
        {f.label}
        {f.required && <span className="text-ink-3"> *</span>}
      </p>
      {(f.state === 'inserted' || f.state === 'edited') && <p className="mt-1 text-[11.5px] font-medium text-ink-2">{t(`state.${f.state}` as PanelKey)}</p>}
      {notes && !draft && (
        <p className="mt-1 text-[12px] text-ink-3">
          {t('savedNotes')}: {notes}
        </p>
      )}
      {draft ? (
        <div className="mt-2 rounded-xl bg-[#f5f5f7] p-2.5">
          <p className="text-[11px] font-medium text-ink-3">
            {t('suggested')} · {t('src.ai')}
          </p>
          <textarea value={value} onChange={(e) => setText(e.target.value)} rows={5} className="mt-1 block w-full resize-y rounded-lg bg-white p-2 text-[12.5px] leading-relaxed focus:outline-none" />
          {f.maxLength && <p className="text-right text-[11px] text-ink-3">{value.length} / {f.maxLength}</p>}
          {draft.points.length > 0 && (
            <div className="mt-1">
              <p className="text-[11px] text-ink-3">{t('why')}</p>
              <ul className="text-[12px] text-ink-2">
                {draft.points.map((p, i) => (
                  <li key={i}>– {p}</li>
                ))}
              </ul>
            </div>
          )}
          {draft.needsUserInput.length > 0 && (
            <p className="mt-1 text-[12px] text-ink-2">
              {t('fillIn')}: {draft.needsUserInput.join('; ')}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-3">
            {/* Never auto-inserted: only on this explicit click. */}
            <Link onClick={() => onInsert(value)}>{t('insert')}</Link>
            <Link onClick={onDraft}>{t('regenerate')}</Link>
            <button type="button" onClick={onDismiss} className="text-[12px] font-medium text-ink-3">
              {t('dismiss')}
            </button>
          </div>
        </div>
      ) : (
        aiMode === 'connected' && (
          <Link className="mt-1.5" onClick={onDraft}>
            {busy ? t('drafting') : t('draft')}
          </Link>
        )
      )}
      <div className="mt-1.5 flex flex-wrap gap-x-3">
        <Link onClick={onReveal}>{t('show')}</Link>
        {(f.state === 'inserted' || f.state === 'edited' || (f.value.trim() && !draft)) &&
          (saved ? (
            <span className="text-[12px] text-ink-3">{t('materialSaved')}</span>
          ) : canSave ? (
            <Link
              onClick={() => {
                onSave()
                setSaved(true)
              }}
            >
              {t('saveMaterial')}
            </Link>
          ) : (
            <span className="text-[12px] text-ink-3">{t('needsApp')}</span>
          ))}
      </div>
    </div>
  )
}

function FileRow({ t, f, onReveal }: { t: PanelT; f: FieldView; onReveal: () => void }) {
  return (
    <div className="border-b border-black/[0.05] px-3 py-2.5 last:border-0">
      <p className="text-[13px] text-ink">{f.label}</p>
      <p className="mt-0.5 text-[12px] text-ink-2">{f.attached ? t('resume.attached', { name: f.value }) : t('resume.notAttached')}</p>
      <Link className="mt-1" onClick={onReveal}>
        {t('resume.show')}
      </Link>
    </div>
  )
}

function JobCard({ t, snap, match, profile, st, onChoose, queue, store }: { t: PanelT; snap: PageSnapshot; match: MatchResult; profile: AutofillProfile | null; st: ExtState; onChoose: (id: string | null) => void; queue: (a: PendingAction, patch?: (s: ExtState) => ExtState) => Promise<ExtState>; store: ExtStore }) {
  const [creating, setCreating] = useState<{ company: string; role: string; location: string; market: Market } | null>(null)
  const key = urlKey(snap.url)
  const pending = Object.values(st.pendingCreates).includes(key)
  const row = (label: string, value: string) => (
    <div className="flex gap-2 text-[12.5px]">
      <span className="w-20 shrink-0 text-ink-3">{label}</span>
      <span className={cn('min-w-0 break-words', value ? 'text-ink' : 'text-ink-3 italic')}>{value || t('unknown')}</span>
    </div>
  )
  const link = (id: string) => {
    onChoose(id)
    void store.update((s) => ({ ...s, links: { ...s.links, [key]: id } }))
  }
  return (
    <Card>
      <div className="flex flex-col gap-1">
        {row(t('job.company'), snap.job.company)}
        {row(t('job.role'), snap.job.title)}
        {row(t('job.location'), snap.job.location)}
        {row(t('job.source'), snap.adapter === 'generic' ? t('mode.generic') : snap.adapter[0].toUpperCase() + snap.adapter.slice(1))}
      </div>
      <div className="mt-2.5 border-t border-black/[0.05] pt-2.5">
        <p className="text-[11.5px] font-medium tracking-wide text-ink-3 uppercase">{t('match.title')}</p>
        {match.kind === 'linked' && (
          <p className="mt-1 text-[13px] text-ink">
            ✓ {match.application.company} — {match.application.role}
            <span className="text-ink-3"> · {t(`match.by.${match.by}` as PanelKey)} · </span>
            <Link onClick={() => onChoose('')}>{t('match.change')}</Link>
          </p>
        )}
        {match.kind === 'ambiguous' && (
          <div className="mt-1">
            <p className="text-[12.5px] text-ink">{t('match.ambiguous')}</p>
            {match.candidates.map((a) => (
              <button key={a.id} type="button" onClick={() => link(a.id)} className="mt-1 block w-full rounded-lg bg-[#f5f5f7] px-2 py-1.5 text-left text-[12.5px] text-ink hover:bg-black/[0.06]">
                {a.company} — {a.role} <span className="text-ink-3">· {a.status}</span>
              </button>
            ))}
            <Link className="mt-1.5" onClick={() => onChoose('none')}>
              {t('match.notThis')}
            </Link>
          </div>
        )}
        {match.kind === 'none' &&
          (pending ? (
            <p className="mt-1 text-[12.5px] text-ink-2">{t('match.pending')}</p>
          ) : creating ? (
            <div className="mt-1.5 flex flex-col gap-1.5">
              <p className="text-[12.5px] font-medium text-ink">{t('match.createConfirm')}</p>
              {(['company', 'role', 'location'] as const).map((k) => (
                <input key={k} value={creating[k]} onChange={(e) => setCreating({ ...creating, [k]: e.target.value })} placeholder={t(`job.${k === 'role' ? 'role' : k}` as PanelKey)} className="rounded-lg bg-[#f5f5f7] px-2 py-1 text-[12.5px] focus:outline-none" />
              ))}
              <Seg value={creating.market} options={[['my', t('market.my')], ['cn', t('market.cn')]]} onChange={(v) => setCreating({ ...creating, market: v as Market })} />
              <div className="flex gap-2">
                <Btn
                  primary
                  disabled={!creating.company.trim() || !creating.role.trim()}
                  onClick={() => {
                    const id = newId()
                    void queue({ id, at: Date.now(), kind: 'create_application', draft: { company: creating.company.trim(), role: creating.role.trim(), location: creating.location.trim(), link: snap.url, jd: snap.job.jd, market: creating.market } }, (s) => ({ ...s, pendingCreates: { ...s.pendingCreates, [id]: key } }))
                    setCreating(null)
                  }}
                >
                  {t('match.createBtn')}
                </Btn>
                <Btn onClick={() => setCreating(null)}>{t('cancel')}</Btn>
              </div>
            </div>
          ) : (
            <div className="mt-1">
              <p className="text-[12.5px] text-ink-2">{t('match.none')}</p>
              {profile && (
                <Link className="mt-1" onClick={() => setCreating({ company: snap.job.company, role: snap.job.title, location: snap.job.location, market: inferMarket(undefined, snap.job.location).market })}>
                  {t('match.create')}
                </Link>
              )}
            </div>
          ))}
      </div>
    </Card>
  )
}

function ResumeCard({ t, profile, app, language, settings, file, onReveal }: { t: PanelT; profile: AutofillProfile | null; app?: AutofillApplication; language: Lang; settings: Settings; file: FieldView; onReveal: (id: string) => void }) {
  const refs = profile?.resumeReferences ?? []
  const studio = app?.resumeId ? refs.find((r) => r.id === app.resumeId) : undefined
  const byLang = refs.filter((r) => r.language === language).sort((a, b) => Number(b.kind === 'tailored' && b.applicationId === app?.id) - Number(a.kind === 'tailored' && a.applicationId === app?.id) || b.updatedAt - a.updatedAt)
  const recommended = studio ?? byLang[0]
  const [chosen, setChosen] = useState('')
  const current = refs.find((r) => r.id === chosen) ?? recommended
  return (
    <Card>
      <p className="text-[11.5px] font-medium tracking-wide text-ink-3 uppercase">{t('resume.title')}</p>
      {current ? (
        <>
          <p className="mt-1 text-[13.5px] font-medium text-ink">
            {current.id === recommended?.id && <span className="mr-1.5 rounded-full bg-ink px-1.5 py-0.5 text-[10.5px] text-white">{t('resume.recommended')}</span>}
            {current.name}
          </p>
          <p className="text-[12px] text-ink-3">
            {current.track} · {current.language.toUpperCase()} · {current.kind}
          </p>
          {current.id === recommended?.id && <p className="mt-0.5 text-[12px] text-ink-2">{studio ? t('resume.reason.studio') : t('resume.reason.lang', { lang: language === 'zh' ? '中文' : 'English' })}</p>}
          <select value={chosen} onChange={(e) => setChosen(e.target.value)} className="mt-2 w-full rounded-lg bg-[#f5f5f7] px-2 py-1 text-[12.5px]" aria-label={t('resume.choose')}>
            <option value="">{t('resume.choose')}</option>
            {refs.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <a href={`${settings.appUrl}/#resume/${encodeURIComponent(current.id)}`} target="_blank" rel="noreferrer" className="mt-2 block text-[12.5px] font-medium text-[#0071e3]">
            {t('resume.open')}
          </a>
        </>
      ) : (
        <p className="mt-1 text-[12.5px] text-ink-3">{t('resume.none')}</p>
      )}
      <p className="mt-2 text-[12px] text-ink-2">{file.attached ? t('resume.attached', { name: file.value }) : t('resume.notAttached')}</p>
      <Link className="mt-0.5" onClick={() => onReveal(file.id)}>
        {t('resume.show')}
      </Link>
      <p className="mt-2 text-[11.5px] leading-relaxed text-ink-3">{t('resume.limit')}</p>
      {settings.formatterUrl ? (
        <a href={settings.formatterUrl} target="_blank" rel="noreferrer" className="mt-1 block text-[12px] font-medium text-[#0071e3]">
          {t('resume.formatter')}
        </a>
      ) : (
        <p className="mt-1 text-[11.5px] text-ink-3">{t('resume.formatterOff')}</p>
      )}
    </Card>
  )
}

function Checklist({ t, fields }: { t: PanelT; fields: FieldView[] }) {
  const resume = fields.find((f) => f.key === 'resume')
  const requiredLeft = fields.filter((f) => f.required && !f.value.trim() && f.kind !== 'file').length
  const open = fields.filter((f) => f.confidence === 'open')
  const visa = fields.filter((f) => f.key === 'visa' || f.key === 'work_auth')
  const legal = fields.filter((f) => f.confidence === 'manual' && f.key === 'legal')
  const items: Array<[string, boolean]> = [
    ...(resume ? [[t('ck.resume'), resume.attached] as [string, boolean]] : []),
    [t('ck.required', { n: requiredLeft }), requiredLeft === 0],
    ...(open.length ? [[t('ck.open'), open.every((f) => f.state === 'inserted' || f.state === 'edited' || f.state === 'skipped' || !!f.value.trim())] as [string, boolean]] : []),
    ...(visa.length ? [[t('ck.visa'), visa.every((f) => !!f.value.trim() || f.state === 'skipped')] as [string, boolean]] : []),
    ...(legal.length ? [[t('ck.legal'), legal.every((f) => !!f.value.trim())] as [string, boolean]] : []),
  ]
  return (
    <Card>
      <p className="text-[11.5px] font-medium tracking-wide text-ink-3 uppercase">{t('checklist')}</p>
      <ul className="mt-1 flex flex-col gap-0.5">
        {items.map(([label, ok]) => (
          <li key={label} className={cn('text-[12.5px]', ok ? 'text-ink' : 'text-ink-3')}>
            {ok ? '✓' : '○'} {label}
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-[11.5px] text-ink-3">{t('ck.note')}</p>
    </Card>
  )
}

function SubmittedCard({ t, app, onMark }: { t: PanelT; app?: AutofillApplication; onMark: () => void }) {
  const [asking, setAsking] = useState(false)
  const applied = app && !['wishlist', 'preparing'].includes(app.status)
  if (!app) return null
  if (applied) return <p className="px-1 text-[12px] text-ink-2">{t('markedPending')}</p>
  return (
    <Card>
      {asking ? (
        <>
          <p className="text-[13px] text-ink">{t('submittedAsk')}</p>
          <div className="mt-2 flex gap-2">
            <Btn
              primary
              onClick={() => {
                onMark()
                setAsking(false)
              }}
            >
              {t('markApplied')}
            </Btn>
            <Btn onClick={() => setAsking(false)}>{t('notYet')}</Btn>
          </div>
        </>
      ) : (
        <Link onClick={() => setAsking(true)}>{t('submitted')}</Link>
      )}
    </Card>
  )
}

function ReviewView({ t, snap, drafts, onClose }: { t: PanelT; snap: PageSnapshot; drafts: Record<string, Draft>; onClose: () => void }) {
  const list = (pred: (f: FieldView) => boolean) => snap.fields.filter(pred).map((f) => f.label || '—')
  const sections: Array<[PanelKey, string[]]> = [
    ['rv.inserted', list((f) => f.state === 'inserted')],
    ['rv.edited', list((f) => f.state === 'edited')],
    ['rv.skipped', list((f) => f.state === 'skipped')],
    ['rv.needs', list((f) => !f.value.trim() && f.state !== 'skipped' && f.kind !== 'file' && (f.required || f.confidence === 'needs_input' || f.confidence === 'manual'))],
    ['rv.ai', list((f) => f.confidence === 'open' && !!drafts[f.id] && (f.state === 'inserted' || f.state === 'edited'))],
  ]
  return (
    <Card>
      <div className="flex items-center">
        <p className="flex-1 text-[14px] font-semibold text-ink">{t('rv.title')}</p>
        <Link onClick={onClose}>{t('close')}</Link>
      </div>
      {sections.map(([k, items]) => (
        <div key={k} className="mt-2.5">
          <p className="text-[11.5px] font-medium text-ink-3">
            {t(k)} · {items.length}
          </p>
          {items.length > 0 && <p className="text-[12.5px] break-words text-ink">{items.join(' · ')}</p>}
        </div>
      ))}
      <p className="mt-3 text-[11.5px] text-ink-3">{t('rv.note')}</p>
    </Card>
  )
}

function SettingsView({ t, settings, onChange, onClose }: { t: PanelT; settings: Settings; onChange: (s: Settings) => void; onClose: () => void }) {
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => onChange({ ...settings, [k]: v })
  const row = 'flex items-center gap-2 border-b border-black/[0.05] py-2 text-[12.5px] last:border-0'
  return (
    <div className="flex min-h-dvh flex-col gap-3 bg-[#f5f5f7] p-3 text-ink">
      <div className="flex items-center">
        <h1 className="flex-1 text-[15px] font-semibold">{t('settings')}</h1>
        <Link onClick={onClose}>{t('close')}</Link>
      </div>
      <Card>
        <div className={row}>
          <span className="flex-1">{t('s.language')}</span>
          <Seg value={settings.language} options={[['auto', t('s.auto')], ['en', 'EN'], ['zh', '中文']]} onChange={(v) => set('language', v as Settings['language'])} />
        </div>
        <div className={row}>
          <span className="flex-1">{t('s.fill')}</span>
          <span className="text-ink-2">{t('s.fillConfirmed')}</span>
        </div>
        <label className={row}>
          <span className="flex-1">{t('s.autoOpen')}</span>
          <input type="checkbox" checked={settings.autoOpenPanel} onChange={(e) => set('autoOpenPanel', e.target.checked)} />
        </label>
        <label className={row}>
          <span className="flex-1">{t('s.confidence')}</span>
          <input type="checkbox" checked={settings.showConfidence} onChange={(e) => set('showConfidence', e.target.checked)} />
        </label>
        <label className="flex flex-col gap-1 border-b border-black/[0.05] py-2 text-[12.5px]">
          {t('s.appUrl')}
          <input value={settings.appUrl} onChange={(e) => set('appUrl', e.target.value.replace(/\/+$/, ''))} className="rounded-lg bg-[#f5f5f7] px-2 py-1 focus:outline-none" />
        </label>
        <label className="flex flex-col gap-1 py-2 text-[12.5px]">
          {t('s.formatter')}
          <input value={settings.formatterUrl} onChange={(e) => set('formatterUrl', e.target.value.trim())} placeholder="https://" className="rounded-lg bg-[#f5f5f7] px-2 py-1 focus:outline-none" />
        </label>
      </Card>
      <p className="px-1 text-[12px] text-ink-3">{t('s.noSubmit')}</p>
    </div>
  )
}
