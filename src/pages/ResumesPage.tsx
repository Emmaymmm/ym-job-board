import { useRef, useState } from 'react'
import { useCareer } from '../career/context'
import { Button } from '../components/ui/Button'
import { Icon } from '../components/ui/Icon'
import { NavButton, Sheet } from '../components/ui/Sheet'
import { errorText, useI18n } from '../i18n/context'
import { openForge } from '../lib/forge'
import { addImported, languageOf, readResumeFile, type ImportedResume } from '../lib/resumeImport'
import { emptySections, sectionsFromParsed, type ResumeVersion } from '../lib/resumes'

/** All résumés in one place: click one to edit it on the A4 page; one button to import. */
export function ResumesPage({ onOpenLibrary }: { onOpenLibrary: () => void }) {
  const { t, locale } = useI18n()
  const { library, setLibrary } = useCareer()
  const [importing, setImporting] = useState(false)
  const resumes = library.resumes.filter((r) => !r.archived).sort((a, b) => Math.max(b.updatedAt, b.forgeUpdatedAt ?? 0) - Math.max(a.updatedAt, a.forgeUpdatedAt ?? 0))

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
        <Button variant="primary" icon="upload" onClick={() => setImporting(true)}>
          {t('rs.import')}
        </Button>
      </div>

      {resumes.length === 0 ? (
        <button type="button" onClick={() => setImporting(true)} className="mt-8 w-full rounded-3xl border border-dashed border-black/[0.1] px-6 py-14 text-center text-[14px] text-ink-2 hover:text-ink">
          <Icon name="upload" className="mx-auto mb-3 size-6 text-ink-3" />
          {t('rs.empty')}
        </button>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {resumes.map((r) => (
            <div key={r.id} className="group relative flex flex-col rounded-2xl border border-black/[0.04] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-all hover:-translate-y-0.5 hover:shadow-[0_8px_24px_-6px_rgba(0,0,0,0.08)]">
              <button type="button" onClick={() => openForge(r.id, r.applicationId)} className="flex flex-1 flex-col p-4 text-left">
                <span className="mb-3 grid aspect-[1/1.2] w-16 place-items-center rounded-md border border-black/[0.06] bg-[#fafafa] text-[10px] font-semibold text-ink-3">A4</span>
                <span className="truncate text-[15px] font-semibold text-ink">{r.name || t('rl.untitled')}</span>
                <span className="mt-0.5 text-[12px] text-ink-3">
                  {[r.language === 'zh' ? t('d.lang.zh') : t('d.lang.en'), r.kind === 'tailored' ? t('rl.tailored') : '', t('resumes.updated', { date: when(r) })].filter(Boolean).join(' · ')}
                </span>
              </button>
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
      )}

      <button type="button" onClick={onOpenLibrary} className="mt-10 flex items-center gap-1 text-[12.5px] text-ink-3 hover:text-ink">
        {t('rs.advanced')}
        <Icon name="chevronRight" className="size-3.5" />
      </button>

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
