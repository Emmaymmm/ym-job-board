import { useMemo, useRef, useState } from 'react'
import { useCareer } from '../../career/context'
import { errorText, useI18n } from '../../i18n/context'
import { factLine } from '../../lib/careerFacts'
import { countryLabel, countryOf } from '../../lib/countries'
import { cn } from '../../lib/format'
import type { MessageKey } from '../../i18n/en'
import { downloadCareerMarkdown } from '../../lib/aiExport'
import { primaryBase } from '../../lib/resumes'
import { parseJobs, readKey, STORAGE_KEY } from '../../lib/storage'
import {
  addUnitForFact,
  cloneSections,
  emptySections,
  newUnit,
  parseResumeFile,
  RESUME_LANGS,
  resumeStatus,
  type ResumeLang,
  type ResumeSections,
  type ResumeTemplate,
  sectionsFromParsed,
  type ResumeVersion,
} from '../../lib/resumes'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { NavButton, Sheet } from '../ui/Sheet'
import { ResumeSheet } from '../resume/ResumeSheet'
import { ResumeStatusTag } from '../resume/StateTag'

/** Résumé Library: tracks × languages × versions, plus tailored copies. */
export function ResumeLibraryPanel() {
  const { t, lang: uiLang } = useI18n()
  const { library, setLibrary, facts } = useCareer()
  const [open, setOpen] = useState<string | null>(null)
  const [importing, setImporting] = useState<{ trackId: string; language: ResumeLang } | null>(null)
  const [newTrack, setNewTrack] = useState({ name: '', description: '' })
  const [showArchived, setShowArchived] = useState(false)
  const [fileError, setFileError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const fileTarget = useRef<{ trackId: string; language: ResumeLang } | null>(null)
  const langName = (l: ResumeLang) => (l === 'zh' ? t('d.lang.zh') : t('d.lang.en'))

  const createBase = (trackId: string, language: ResumeLang, sections: ResumeSections, template: ResumeTemplate = 'classic', name = '') => {
    const track = library.tracks.find((x) => x.id === trackId)
    const version = Math.max(0, ...library.resumes.filter((r) => r.kind === 'base' && r.trackId === trackId && r.language === language).map((r) => r.version)) + 1
    const now = Date.now()
    const resume: ResumeVersion = {
      id: crypto.randomUUID(),
      kind: 'base',
      trackId,
      language,
      market: '',
      name: name || `${t('rl.baseName', { track: track?.name ?? '', lang: language.toUpperCase() })} ${t('rl.version', { n: version })}`,
      version,
      applicationId: '',
      opportunityId: '',
      baseResumeId: '',
      sections,
      template,
      archived: false,
      ignoredFactIds: [],
      createdAt: now,
      updatedAt: now,
    }
    setLibrary((l) => ({ ...l, resumes: [...l.resumes, resume] }))
    setOpen(resume.id)
  }

  /** Structure from Career Facts. Fact text is used only where it is already in the résumé's language; other bullets start empty for you to write natively. */
  const fromFacts = (trackId: string, language: ResumeLang) => {
    let s = emptySections()
    for (const f of facts) {
      const isZh = /[一-鿿]/.test(f.text)
      const sameLang = language === 'zh' ? isZh : !isZh
      s = addUnitForFact(s, f, newUnit(sameLang ? f.text : '', 'draft', [f.id]))
    }
    createBase(trackId, language, s)
  }

  /** A résumé file (.json) exported from this app — or prepared for it — becomes a new base résumé. Its own language wins. */
  const importFile = async (file: File) => {
    const target = fileTarget.current
    if (!target) return
    setFileError('')
    try {
      const parsed = parseResumeFile(JSON.parse(await file.text()))
      if (!parsed) throw new Error('not a résumé file')
      createBase(target.trackId, parsed.language, parsed.sections, parsed.template, parsed.name)
    } catch {
      setFileError(t('rl.importFileError'))
    }
  }

  const resumes = library.resumes.filter((r) => showArchived || !r.archived)
  // Tailored copies are listed together, found by company, role, country or language.
  const [query, setQuery] = useState('')
  const [country, setCountry] = useState('')
  const [language, setLanguage] = useState<ResumeLang | ''>('')
  const jobs = useMemo(() => new Map(parseJobs(readKey(STORAGE_KEY)).map((j) => [j.id, j])), [])
  const tailored = resumes
    .filter((r) => r.kind === 'tailored')
    .map((r) => {
      const job = jobs.get(r.applicationId)
      const company = r.company || job?.company || r.name.split(' — ')[0]
      const role = r.role || job?.role || ''
      return { r, company, role, country: r.country || (job ? countryOf(job) : r.market === 'cn' ? 'China' : '') }
    })
    .sort((a, b) => b.r.updatedAt - a.r.updatedAt)
  const countries = [...new Set(tailored.map((x) => x.country))]
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const found = tailored.filter((x) => {
    const text = `${x.company} ${x.role} ${x.r.name} ${x.country} ${countryLabel(x.country, 'zh')}`.toLowerCase()
    return (!country || x.country === country) && (!language || x.r.language === language) && words.every((w) => text.includes(w))
  })
  const chip = (on: boolean) => cn('rounded-full px-3 py-1 text-[12.5px] font-medium', on ? 'bg-ink text-white' : 'bg-black/[0.05] text-ink-2 hover:text-ink')

  const archivedCount = library.resumes.filter((r) => r.archived).length
  const row = (r: ResumeVersion, label = r.name, meta = '') => (
    <div key={r.id} className="flex items-center gap-3 border-b border-black/[0.05] py-2.5 last:border-0">
      <button type="button" onClick={() => setOpen(r.id)} className="min-w-0 flex-1 text-left">
        <span className="block truncate text-[13.5px] text-ink">{label || t('rl.untitled')}</span>
        <span className="flex items-center gap-2 text-[11.5px] text-ink-3">
          {r.kind === 'base' && library.primary[r.language] === r.id && <span className="rounded-full bg-ink px-1.5 py-px text-[10.5px] font-semibold text-white">{t('rl.main')}</span>}
          {meta && <span className="font-medium text-ink-2">{meta}</span>}
          {new Date(r.updatedAt).toLocaleDateString(uiLang === 'zh' ? 'zh-CN' : 'en-US')}
          <ResumeStatusTag status={resumeStatus(r, facts)} />
        </span>
      </button>
      {r.kind === 'base' && !r.archived && library.primary[r.language] !== r.id && (
        <button type="button" onClick={() => setLibrary((l) => ({ ...l, primary: { ...l.primary, [r.language]: r.id } }))} className="text-[12px] font-medium text-[#0071e3]">
          {t('rl.setMain')}
        </button>
      )}
      {r.kind === 'base' && !r.archived && (
        <button
          type="button"
          title={t('rl.newVersion')}
          onClick={() => createBase(r.trackId, r.language, cloneSections(r.sections), r.template)}
          className="text-[12px] font-medium text-ink-3 hover:text-ink"
        >
          {t('rl.newVersion')}
        </button>
      )}
      <button
        type="button"
        onClick={() => setLibrary((l) => ({ ...l, resumes: l.resumes.map((x) => (x.id === r.id ? { ...x, archived: !x.archived } : x)) }))}
        className="text-[12px] font-medium text-ink-3 hover:text-ink"
      >
        {r.archived ? t('rl.unarchive') : t('rl.archive')}
      </button>
    </div>
  )

  return (
    <div className="flex flex-col gap-7">
      <p className="max-w-2xl text-[14px] leading-relaxed text-ink-2">{t('rl.intro')}</p>

      <div className="rounded-2xl bg-white px-4 py-3 shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
        <p className="text-[13px] text-ink-2">{t('rl.mainHint')}</p>
        <div className="mt-2 flex flex-col">
          {RESUME_LANGS.map((l) => {
            const main = primaryBase(library, l)
            return main ? row(main, main.name, l === 'en' ? 'ENG' : 'CN') : <p key={l} className="py-2 text-[12.5px] text-[#a2524b]">{t('rl.mainNone', { lang: t(`d.lang.${l}` as MessageKey) })}</p>
          })}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <Button icon="download" onClick={() => downloadCareerMarkdown(library, facts)}>
            {t('rl.aiExport')}
          </Button>
          <span className="text-[12px] text-ink-3">{t('rl.aiExportHint')}</span>
        </div>
      </div>

      {tailored.length > 0 && (
        <section className="rounded-3xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.04)] sm:p-5">
          <h3 className="text-[17px] font-semibold tracking-[-0.01em] text-ink">{t('rl.tailored')}</h3>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('rl.search')} aria-label={t('rl.search')} className="mt-3 w-full rounded-xl bg-black/[0.05] px-3 py-2 text-[14px] text-ink focus:bg-white focus:outline-none" />
          <div className="mt-3 flex flex-wrap gap-2">
            {['', ...countries.filter(Boolean)].map((c) => (
              <button key={c || 'all'} type="button" aria-pressed={country === c} onClick={() => setCountry(c)} className={chip(country === c)}>
                {c ? countryLabel(c, uiLang) : t('rl.allCountries')}
              </button>
            ))}
            <span className="mx-1 w-px self-stretch bg-black/[0.08]" />
            {(['en', 'zh'] as const).map((l) => (
              <button key={l} type="button" aria-pressed={language === l} onClick={() => setLanguage(language === l ? '' : l)} className={chip(language === l)}>
                {l === 'en' ? 'ENG' : 'CN'}
              </button>
            ))}
          </div>
          <div className="mt-2">
            {found.length ? found.map((x) => row(x.r, [x.company, x.role].filter(Boolean).join(' · '), [x.r.language === 'en' ? 'ENG' : 'CN', x.country && countryLabel(x.country, uiLang)].filter(Boolean).join(' · '))) : <p className="py-3 text-[13px] text-ink-3">{t('rl.noMatch')}</p>}
          </div>
        </section>
      )}

      {library.tracks.map((track) => (
        <section key={track.id} className="rounded-3xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.04)] sm:p-5">
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1">
              <input
                value={track.name}
                onChange={(e) => setLibrary((l) => ({ ...l, tracks: l.tracks.map((x) => (x.id === track.id ? { ...x, name: e.target.value } : x)) }))}
                className="w-full bg-transparent text-[17px] font-semibold tracking-[-0.01em] text-ink focus:outline-none"
              />
              <input
                value={track.description}
                onChange={(e) => setLibrary((l) => ({ ...l, tracks: l.tracks.map((x) => (x.id === track.id ? { ...x, description: e.target.value } : x)) }))}
                placeholder={t('rl.trackDesc')}
                className="w-full bg-transparent text-[12.5px] text-ink-3 focus:outline-none"
              />
            </div>
            {!track.builtin && !library.resumes.some((r) => r.trackId === track.id) && (
              <button type="button" onClick={() => setLibrary((l) => ({ ...l, tracks: l.tracks.filter((x) => x.id !== track.id) }))} className="text-[12px] text-ink-3 hover:text-[#d70015]">
                {t('rl.removeTrack')}
              </button>
            )}
          </div>
          <div className="mt-4 grid gap-5 md:grid-cols-2">
            {RESUME_LANGS.map((language) => {
              const mine = resumes.filter((r) => r.trackId === track.id && r.language === language)
              const base = mine.filter((r) => r.kind === 'base').sort((a, b) => b.version - a.version)
              return (
                <div key={language} className="min-w-0">
                  <p className="text-[12px] font-semibold tracking-wide text-ink-2 uppercase">{langName(language)}</p>
                  <p className="mt-2 text-[11.5px] font-medium text-ink-3">{t('rl.base')}</p>
                  {base.length ? base.map((r) => row(r)) : <p className="py-2 text-[12.5px] text-ink-3">{t('rl.empty')}</p>}
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                    <button type="button" onClick={() => createBase(track.id, language, emptySections())} className="text-[12.5px] font-medium text-[#0071e3]">
                      + {t('rl.newBlank')}
                    </button>
                    <button type="button" onClick={() => setImporting({ trackId: track.id, language })} className="text-[12.5px] font-medium text-[#0071e3]">
                      {t('rl.import')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        fileTarget.current = { trackId: track.id, language }
                        fileInput.current?.click()
                      }}
                      className="text-[12.5px] font-medium text-[#0071e3]"
                    >
                      {t('rl.importFile')}
                    </button>
                    {facts.length > 0 && (
                      <button type="button" onClick={() => fromFacts(track.id, language)} className="text-[12.5px] font-medium text-[#0071e3]">
                        {t('rl.fromFacts')}
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      ))}

      <div className="flex flex-col gap-2 rounded-2xl border border-dashed border-black/[0.1] p-4 sm:flex-row sm:items-center">
        <input value={newTrack.name} onChange={(e) => setNewTrack((x) => ({ ...x, name: e.target.value }))} placeholder={t('rl.trackName')} className="rounded-lg bg-black/[0.05] px-2.5 py-1.5 text-[13px] text-ink focus:bg-white focus:outline-none sm:w-48" />
        <input value={newTrack.description} onChange={(e) => setNewTrack((x) => ({ ...x, description: e.target.value }))} placeholder={t('rl.trackDesc')} className="min-w-0 flex-1 rounded-lg bg-black/[0.05] px-2.5 py-1.5 text-[13px] text-ink focus:bg-white focus:outline-none" />
        <Button
          icon="plus"
          disabled={!newTrack.name.trim()}
          onClick={() => {
            setLibrary((l) => ({ ...l, tracks: [...l.tracks, { id: crypto.randomUUID(), name: newTrack.name.trim(), description: newTrack.description.trim(), keywords: [], builtin: false }] }))
            setNewTrack({ name: '', description: '' })
          }}
        >
          {t('rl.addTrack')}
        </Button>
      </div>

      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void importFile(f)
        }}
      />
      {fileError && <p className="text-[13px] text-[#a2524b]">{fileError}</p>}

      {archivedCount > 0 && (
        <button type="button" onClick={() => setShowArchived((v) => !v)} className="self-start text-[12.5px] text-ink-3 hover:text-ink">
          <Icon name={showArchived ? 'chevronLeft' : 'chevronRight'} className="mr-1 inline size-3" />
          {t('rl.archived', { n: archivedCount })}
        </button>
      )}

      {open && <ResumeSheet resumeId={open} onClose={() => setOpen(null)} />}
      {importing && (
        <ImportSheet
          onClose={() => setImporting(null)}
          onParsed={(sections) => {
            createBase(importing.trackId, importing.language, sections)
            setImporting(null)
          }}
          facts={facts.map(factLine)}
        />
      )}
    </div>
  )
}

function ImportSheet({ onClose, onParsed, facts }: { onClose: () => void; onParsed: (s: ResumeSections) => void; facts: string[] }) {
  const { t } = useI18n()
  const { agent } = useCareer()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async () => {
    setBusy(true)
    setError('')
    try {
      onParsed(sectionsFromParsed(await agent.parseResume({ text, facts })))
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet
      onClose={onClose}
      labelledBy="import-resume-title"
      nav={[
        <NavButton key="l" onClick={onClose}>
          {t('modal.cancel')}
        </NavButton>,
        <h2 key="c" id="import-resume-title" className="text-[15px] font-semibold text-ink">
          {t('rl.importTitle')}
        </h2>,
        <NavButton key="r" strong disabled={!text.trim() || busy} onClick={() => void submit()}>
          {t('paste.import')}
        </NavButton>,
      ]}
    >
      <div className="flex flex-col gap-3 overflow-y-auto px-4 pt-5 pb-6 sm:px-5">
        <p className="px-1 text-[13px] leading-relaxed text-ink-2">{t('rl.importHint')}</p>
        <textarea autoFocus rows={16} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('rl.importPh')} className="block w-full resize-y rounded-2xl bg-white px-4 py-3 text-[13px] leading-relaxed text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.03)] focus:outline-none" />
        {error && <p className="px-1 text-[13px] text-[#a2524b]">{error}</p>}
      </div>
    </Sheet>
  )
}
