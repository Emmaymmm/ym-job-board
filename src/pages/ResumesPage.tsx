import { useMemo, useRef, useState } from 'react'
import { useCareer } from '../career/context'
import { Button, Spinner } from '../components/ui/Button'
import { Icon } from '../components/ui/Icon'
import { NavButton, Sheet } from '../components/ui/Sheet'
import { errorText, useI18n } from '../i18n/context'
import { openForge } from '../lib/forge'
import { cn } from '../lib/format'
import { factLine } from '../lib/careerFacts'
import { countryLabel, countryOf, inferCountry } from '../lib/countries'
import { parseJobs, readKey, STORAGE_KEY } from '../lib/storage'
import { applyForgeTailor, copyProfile, forgeDocOf, forgeTailorInputs, makeForgeTailoredCopy } from '../lib/forgeTailor'
import { addImported, languageOf, readResumeFile, type ImportedResume } from '../lib/resumeImport'
import { emptySections, sectionsFromParsed, tailoredName, type ResumeVersion } from '../lib/resumes'

/** All résumés in one place: click one to edit it on the A4 page; one button to import. */
export function ResumesPage({ onOpenLibrary }: { onOpenLibrary: () => void }) {
  const { t, lang, locale } = useI18n()
  const { library, setLibrary } = useCareer()
  const [query, setQuery] = useState('')
  const [country, setCountry] = useState('')
  const [language, setLanguage] = useState<ResumeVersion['language'] | ''>('')
  const [importing, setImporting] = useState(false)
  /** Tailor sheet: open with the résumé to start from ('' = let the user pick). */
  const [tailorFrom, setTailorFrom] = useState<string | null>(null)
  /** Copy-personal-info sheet: the résumé that receives the details. */
  const [profileTo, setProfileTo] = useState<ResumeVersion | null>(null)
  const resumes = library.resumes.filter((r) => !r.archived).sort((a, b) => Math.max(b.updatedAt, b.forgeUpdatedAt ?? 0) - Math.max(a.updatedAt, a.forgeUpdatedAt ?? 0))

  const jobs = useMemo(() => new Map(parseJobs(readKey(STORAGE_KEY)).map((j) => [j.id, j])), [])
  const items = resumes.map((r) => {
    const job = jobs.get(r.applicationId)
    const company = r.company || job?.company || ''
    const role = r.role || job?.role || ''
    const label = r.kind === 'tailored' && (company || role) ? [company, role].filter(Boolean).join(' · ') : r.name || t('rl.untitled')
    return { r, label, text: `${label} ${r.name}`, country: r.country || (job ? countryOf(job) : '') }
  })
  const countries = [...new Set(items.map((x) => x.country).filter(Boolean))]
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const found = items.filter((x) => {
    const text = `${x.text} ${x.country} ${countryLabel(x.country, 'zh')}`.toLowerCase()
    return (!country || x.country === country) && (!language || x.r.language === language) && words.every((w) => text.includes(w))
  })
  const chip = (on: boolean) => cn('rounded-full px-3 py-1 text-[12.5px] font-medium', on ? 'bg-ink text-white' : 'bg-black/[0.05] text-ink-2 hover:text-ink')

  /** Adds the résumé and opens it in the A4 editor (the hash change lands after this render). */
  const add = (r: ImportedResume) => {
    const next = addImported(library, r, t('rs.defaultName'))
    setLibrary(() => next.library)
    openForge(next.id)
  }

  const remove = (r: ResumeVersion) => {
    if (!confirm(t('rs.removeConfirm', { name: r.name || t('rl.untitled') }))) return
    setLibrary((lib) => ({ ...lib, resumes: lib.resumes.map((x) => (x.id === r.id ? { ...x, archived: true } : x)) }))
  }

  const when = (r: ResumeVersion) => new Date(Math.max(r.updatedAt, r.forgeUpdatedAt ?? 0)).toLocaleDateString(locale)

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-8 pb-24 sm:px-8">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[32px] leading-tight font-bold tracking-[-0.03em] text-ink">{t('rs.title')}</h2>
          <p className="mt-1.5 max-w-2xl text-[14px] leading-relaxed text-ink-2">{t('rs.intro')}</p>
        </div>
        <Button icon="plus" onClick={() => add({ name: '', language: 'zh', template: 'classic', sections: emptySections() })}>
          {t('rs.new')}
        </Button>
        <Button icon="upload" onClick={() => setImporting(true)}>
          {t('rs.import')}
        </Button>
        {resumes.length > 0 && (
          <Button variant="primary" icon="sparkles" onClick={() => setTailorFrom('')}>
            {t('rt.open')}
          </Button>
        )}
      </div>

      {resumes.length === 0 ? (
        <button type="button" onClick={() => setImporting(true)} className="mt-8 w-full rounded-3xl border border-dashed border-black/[0.1] px-6 py-14 text-center text-[14px] text-ink-2 hover:text-ink">
          <Icon name="upload" className="mx-auto mb-3 size-6 text-ink-3" />
          {t('rs.empty')}
        </button>
      ) : (
        <>
        <div className="mt-6">
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('rl.search')} aria-label={t('rl.search')} className="w-full rounded-xl bg-black/[0.05] px-3 py-2 text-[14px] text-ink focus:bg-white focus:outline-none" />
          <div className="mt-3 flex flex-wrap gap-2">
            {['', ...countries].map((c) => (
              <button key={c || 'all'} type="button" aria-pressed={country === c} onClick={() => setCountry(c)} className={chip(country === c)}>
                {c ? countryLabel(c, lang) : t('rl.allCountries')}
              </button>
            ))}
            <span className="mx-1 w-px self-stretch bg-black/[0.08]" />
            {(['en', 'zh'] as const).map((l) => (
              <button key={l} type="button" aria-pressed={language === l} onClick={() => setLanguage(language === l ? '' : l)} className={chip(language === l)}>
                {l === 'en' ? 'ENG' : 'CN'}
              </button>
            ))}
          </div>
        </div>
        {found.length === 0 && <p className="mt-6 text-[13px] text-ink-3">{t('rl.noMatch')}</p>}
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {found.map(({ r, label, country: place }) => (
            <div key={r.id} className="group relative flex flex-col rounded-2xl border border-black/[0.04] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-all hover:-translate-y-0.5 hover:shadow-[0_8px_24px_-6px_rgba(0,0,0,0.08)]">
              <button type="button" onClick={() => openForge(r.id, r.applicationId)} className="flex flex-1 flex-col p-4 text-left">
                <span className="mb-3 grid aspect-[1/1.2] w-16 place-items-center rounded-md border border-black/[0.06] bg-[#fafafa] text-[10px] font-semibold text-ink-3">A4</span>
                <span className="truncate text-[15px] font-semibold text-ink" title={r.name}>{label}</span>
                <span className="mt-0.5 text-[12px] text-ink-3">
                  {[r.language === 'zh' ? 'CN' : 'ENG', place && countryLabel(place, lang), r.kind === 'tailored' ? t('rl.tailored') : '', t('resumes.updated', { date: when(r) })].filter(Boolean).join(' · ')}
                </span>
              </button>
              <div className="flex gap-1 border-t border-black/[0.05] px-3 py-2">
                <button type="button" onClick={() => setTailorFrom(r.id)} className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium text-[#0071e3] hover:bg-[#0071e3]/[0.07]">
                  <Icon name="sparkles" className="size-3.5" />
                  {t('rt.fromThis')}
                </button>
                {resumes.length > 1 && (
                  <button type="button" onClick={() => setProfileTo(r)} className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium text-ink-2 hover:bg-black/[0.05] hover:text-ink">
                    <Icon name="person" className="size-3.5" />
                    {t('rp.open')}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => remove(r)}
                title={t('rs.remove')}
                aria-label={t('rs.remove')}
                className="absolute top-3 right-3 grid size-8 place-items-center rounded-full text-ink-3 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-black/[0.05] hover:text-[#d70015] focus:opacity-100"
              >
                <Icon name="trash" className="size-4" />
              </button>
            </div>
          ))}
        </div>
        </>
      )}

      <button type="button" onClick={onOpenLibrary} className="mt-10 flex items-center gap-1 text-[12.5px] text-ink-3 hover:text-ink">
        {t('rs.advanced')}
        <Icon name="chevronRight" className="size-3.5" />
      </button>

      {tailorFrom !== null && <TailorSheet resumes={resumes} initialId={tailorFrom} onClose={() => setTailorFrom(null)} />}
      {profileTo && <CopyProfileSheet target={profileTo} resumes={resumes.filter((x) => x.id !== profileTo.id)} onClose={() => setProfileTo(null)} />}

      {importing && (
        <ImportResumeSheet
          onClose={() => setImporting(false)}
          onImported={(r) => {
            setImporting(false)
            add(r)
          }}
        />
      )}
    </div>
  )
}

/** One import for everything: pasted text, or a file (.json from this app or Resume Forge, .md, .txt). */
function ImportResumeSheet({ onClose, onImported }: { onClose: () => void; onImported: (r: ImportedResume) => void }) {
  const { t } = useI18n()
  const { agent } = useCareer()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  /** Plain résumé text: split into sections (wording kept as written). */
  const fromText = async (raw: string) => {
    const parsed = await agent.parseResume({ text: raw, facts: [] })
    return { name: '', language: languageOf(raw), template: 'classic' as const, sections: sectionsFromParsed(parsed) }
  }

  const run = async (fn: () => Promise<ImportedResume>) => {
    setBusy(true)
    setError('')
    try {
      onImported(await fn())
    } catch (e) {
      const code = e instanceof Error ? e.message : ''
      setError(code === 'bad_json' ? t('rs.err.badJson') : code === 'not_resume' ? t('rs.err.notResume') : errorText(e, t))
    } finally {
      setBusy(false)
    }
  }

  const onFile = (f: File) =>
    run(async () => {
      if (/\.(pdf|docx?|pages)$/i.test(f.name)) throw new Error(t('rs.err.pdf'))
      const content = await f.text()
      const r = readResumeFile(f.name, content)
      return r === 'text' ? fromText(content) : { ...r, name: r.name || f.name.replace(/\.[^.]+$/, '') }
    })

  const onPaste = () =>
    run(async () => {
      const r = readResumeFile('', text)
      return r === 'text' ? fromText(text) : r
    })

  return (
    <Sheet
      onClose={onClose}
      labelledBy="import-resume-title"
      nav={[
        <NavButton key="l" onClick={onClose}>
          {t('modal.cancel')}
        </NavButton>,
        <h2 key="c" id="import-resume-title" className="text-[15px] font-semibold text-ink">
          {t('rs.import')}
        </h2>,
        <NavButton key="r" strong disabled={!text.trim() || busy} onClick={() => void onPaste()}>
          {t('paste.import')}
        </NavButton>,
      ]}
    >
      <div className="flex flex-col gap-4 overflow-y-auto px-4 pt-5 pb-6 sm:px-5">
        <section className="flex flex-col gap-2 rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.03)]">
          <p className="text-[14px] font-medium text-ink">{t('rs.pasteTitle')}</p>
          <p className="text-[12.5px] leading-relaxed text-ink-3">{t('rs.pasteHint')}</p>
          <textarea
            autoFocus
            rows={12}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t('rl.importPh')}
            className="block w-full resize-y rounded-xl bg-black/[0.04] px-3 py-2.5 text-[13px] leading-relaxed text-ink focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0071e3]/25"
          />
          <div>
            <Button variant="primary" loading={busy} disabled={!text.trim() || busy} onClick={() => void onPaste()}>
              {t('paste.import')}
            </Button>
          </div>
        </section>
        <section className="flex flex-col gap-2 rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.03)]">
          <p className="text-[14px] font-medium text-ink">{t('rs.fileTitle')}</p>
          <p className="text-[12.5px] leading-relaxed text-ink-3">{t('rs.fileHint')}</p>
          <div>
            <Button icon="upload" disabled={busy} onClick={() => fileRef.current?.click()}>
              {t('rs.chooseFile')}
            </Button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".json,.md,.markdown,.txt,application/json,text/markdown,text/plain"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void onFile(f)
            }}
          />
        </section>
        {error && <p className="px-1 text-[13px] text-[#a2524b]">{error}</p>}
      </div>
    </Sheet>
  )
}

const inputCls = 'block w-full rounded-xl bg-black/[0.04] px-3 py-2.5 text-[13px] leading-relaxed text-ink focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0071e3]/25'
const cardCls = 'flex flex-col gap-2 rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.03)]'

/**
 * One click from a JD to a tailored résumé: pick the résumé to start from, paste the JD,
 * and a tailored copy opens in the A4 editor. The starting résumé is never changed.
 */
function TailorSheet({ resumes, initialId, onClose }: { resumes: ResumeVersion[]; initialId: string; onClose: () => void }) {
  const { t, lang } = useI18n()
  const { library, setLibrary, agent, mode, facts } = useCareer()
  // Default: the résumé the user clicked, else their most recent main (non-tailored) one.
  const [baseId, setBaseId] = useState(() => initialId || (resumes.find((r) => r.kind === 'base') ?? resumes[0])?.id || '')
  const [company, setCompany] = useState('')
  const [role, setRole] = useState('')
  const [jd, setJd] = useState('')
  // Applications still being prepared: picking one fills in the job and links the copy to it.
  const jobs = useMemo(() => parseJobs(readKey(STORAGE_KEY)).filter((j) => j.status === 'preparing').sort((a, b) => b.updatedAt - a.updatedAt), [])
  const [jobId, setJobId] = useState('')
  const job = jobs.find((j) => j.id === jobId)
  const pickJob = (id: string) => {
    setJobId(id)
    const j = jobs.find((x) => x.id === id)
    if (!j) return
    setCompany(j.company)
    setRole(j.role)
    if (j.jd) setJd(j.jd)
  }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const base = resumes.find((r) => r.id === baseId)
  const factLines = useMemo(() => facts.map(factLine), [facts])

  const run = async () => {
    if (!base || !jd.trim()) return
    setBusy(true)
    setError('')
    try {
      const doc = forgeDocOf(base)
      const track = library.tracks.find((x) => x.id === base.trackId)
      const r = await agent.tailor({
        language: lang,
        profileNotes: '',
        facts: factLines,
        resumeLanguage: base.language,
        trackName: track?.name ?? '',
        job: { title: role.trim(), company: company.trim(), jd: jd.trim() },
        ...forgeTailorInputs(doc),
      })
      const { doc: tailored } = applyForgeTailor(doc, r)
      const name = tailoredName(company, role) || t('rt.copyName', { label: t('rt.unnamedJob'), base: base.name || t('rl.untitled') })
      const version = library.resumes.filter((x) => x.kind === 'tailored' && (job ? x.applicationId === job.id && x.language === base.language : x.baseResumeId === base.id)).length + 1
      const copy = makeForgeTailoredCopy(base, tailored, {
        name,
        jd: jd.trim(),
        version,
        company: company.trim(),
        role: role.trim(),
        country: job ? countryOf(job) : inferCountry(jd),
        applicationId: job?.id ?? '',
        opportunityId: job?.opportunityId ?? '',
      })
      setLibrary((l) => ({ ...l, resumes: [...l.resumes, copy] }))
      onClose()
      openForge(copy.id)
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      onClose={onClose}
      labelledBy="tailor-title"
      nav={[
        <NavButton key="l" onClick={onClose}>
          {t('modal.cancel')}
        </NavButton>,
        <h2 key="c" id="tailor-title" className="text-[15px] font-semibold text-ink">
          {t('rt.title')}
        </h2>,
        <NavButton key="r" strong disabled={!base || !jd.trim() || busy} onClick={() => void run()}>
          {t('rt.generate')}
        </NavButton>,
      ]}
    >
      <div className="flex flex-col gap-4 overflow-y-auto px-4 pt-5 pb-6 sm:px-5">
        <section className={cardCls}>
          <p className="text-[14px] font-medium text-ink">{t('rt.base')}</p>
          <select value={baseId} onChange={(e) => setBaseId(e.target.value)} className={inputCls}>
            {resumes.map((r) => (
              <option key={r.id} value={r.id}>
                {(r.name || t('rl.untitled')) + (r.kind === 'tailored' ? ` (${t('rl.tailored')})` : '')}
              </option>
            ))}
          </select>
          <p className="text-[12.5px] leading-relaxed text-ink-3">{t('rt.baseHint')}</p>
        </section>
        <section className={cardCls}>
          <p className="text-[14px] font-medium text-ink">{t('rt.job')}</p>
          {jobs.length > 0 && (
            <select value={jobId} onChange={(e) => pickJob(e.target.value)} aria-label={t('rt.pickJob')} className={inputCls}>
              <option value="">{t('rt.pickJob')}</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {[j.company, j.role].filter(Boolean).join(' · ')}
                </option>
              ))}
            </select>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <input value={company} onChange={(e) => setCompany(e.target.value)} placeholder={t('rt.company')} className={inputCls} />
            <input value={role} onChange={(e) => setRole(e.target.value)} placeholder={t('rt.role')} className={inputCls} />
          </div>
          <textarea autoFocus rows={12} value={jd} onChange={(e) => setJd(e.target.value)} placeholder={t('rt.jdPh')} className={cn(inputCls, 'resize-y')} />
          <p className="text-[12.5px] leading-relaxed text-ink-3">{t('rt.hint')}</p>
          {mode === 'demo' && <p className="text-[12px] text-ink-3">{t('st.demoTailor')}</p>}
          <div className="flex items-center gap-3">
            <Button variant="primary" icon="sparkles" loading={busy} disabled={!base || !jd.trim() || busy} onClick={() => void run()}>
              {t('rt.generate')}
            </Button>
            {busy && (
              <span className="flex items-center gap-2 text-[13px] text-ink-2">
                <Spinner className="text-ink-3" />
                {t('st.tailoring')}
              </span>
            )}
          </div>
        </section>
        {error && <p className="px-1 text-[13px] text-[#a2524b]">{error}</p>}
      </div>
    </Sheet>
  )
}

/** Copies name, contact details and photo from another résumé, in one click. */
function CopyProfileSheet({ target, resumes, onClose }: { target: ResumeVersion; resumes: ResumeVersion[]; onClose: () => void }) {
  const { t } = useI18n()
  const { setLibrary } = useCareer()
  const [sourceId, setSourceId] = useState(resumes[0]?.id ?? '')
  const source = resumes.find((r) => r.id === sourceId)
  const preview = source ? ((forgeDocOf(source).profile ?? {}) as Record<string, string>) : {}

  const apply = () => {
    if (!source) return
    setLibrary((l) => ({ ...l, resumes: l.resumes.map((r) => (r.id === target.id ? copyProfile(r, source) : r)) }))
    onClose()
  }

  return (
    <Sheet
      onClose={onClose}
      labelledBy="copy-profile-title"
      nav={[
        <NavButton key="l" onClick={onClose}>
          {t('modal.cancel')}
        </NavButton>,
        <h2 key="c" id="copy-profile-title" className="text-[15px] font-semibold text-ink">
          {t('rp.title')}
        </h2>,
        <NavButton key="r" strong disabled={!source} onClick={apply}>
          {t('rp.apply')}
        </NavButton>,
      ]}
    >
      <div className="flex flex-col gap-4 overflow-y-auto px-4 pt-5 pb-6 sm:px-5">
        <section className={cardCls}>
          <p className="text-[14px] font-medium text-ink">{t('rp.from')}</p>
          <select value={sourceId} onChange={(e) => setSourceId(e.target.value)} className={inputCls}>
            {resumes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name || t('rl.untitled')}
              </option>
            ))}
          </select>
          <p className="text-[12.5px] leading-relaxed text-ink-3">{t('rp.hint', { name: target.name || t('rl.untitled') })}</p>
          {source && (
            <div className="flex items-center gap-3 rounded-xl bg-black/[0.03] p-3">
              {preview.photo && <img src={preview.photo} alt="" className="h-14 w-11 rounded object-cover" />}
              <div className="min-w-0 text-[12.5px] leading-relaxed text-ink-2">
                <p className="font-semibold text-ink">{preview.name}</p>
                <p className="truncate">{[preview.phone, preview.email, preview.location, preview.website].filter(Boolean).join(' · ')}</p>
              </div>
            </div>
          )}
        </section>
      </div>
    </Sheet>
  )
}
