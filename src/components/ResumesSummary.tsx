import { useState } from 'react'
import { useCareer } from '../career/context'
import { errorText, useI18n } from '../i18n/context'
import { downloadDocx, printResume } from '../lib/resumeExport'
import type { ResumeVersion } from '../lib/resumes'
import { ResumeSheet } from './resume/ResumeSheet'
import { openForge } from '../lib/forge'
import { Icon } from './ui/Icon'

/** Dashboard strip of base résumés: open to edit, or download straight away. */
export function ResumesSummary({ onViewAll }: { onViewAll: () => void }) {
  const { t, lang, locale } = useI18n()
  const { library } = useCareer()
  const [open, setOpen] = useState<string | null>(null)
  const [error, setError] = useState('')
  const resumes = library.resumes.filter((r) => r.kind === 'base' && !r.archived).sort((a, b) => b.updatedAt - a.updatedAt)
  const trackName = (r: ResumeVersion) => library.tracks.find((x) => x.id === r.trackId)?.name ?? ''

  const run = (fn: () => unknown) => {
    setError('')
    try {
      const p = fn()
      if (p instanceof Promise) p.catch((e) => setError(errorText(e, t)))
    } catch (e) {
      setError(errorText(e, t))
    }
  }

  const action = 'rounded-full bg-black/[0.05] px-2.5 py-1 text-[12px] font-medium text-ink transition-colors hover:bg-black/[0.09]'

  return (
    <section className="px-4 pb-7 sm:px-8" aria-labelledby="resumes-title">
      <div className="mb-3 flex items-center gap-3">
        <h2 id="resumes-title" className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
          {t('resumes.title')}
        </h2>
        <button type="button" onClick={onViewAll} className="ml-auto flex items-center gap-0.5 text-[12.5px] font-medium text-ink-2 hover:text-ink">
          {t('resumes.viewAll')}
          <Icon name="chevronRight" className="size-3.5" />
        </button>
      </div>
      {resumes.length === 0 ? (
        <button type="button" onClick={onViewAll} className="w-full rounded-2xl border border-dashed border-black/[0.08] px-4 py-4 text-left text-[13px] text-ink-3 hover:text-ink">
          {t('resumes.empty')}
        </button>
      ) : (
        <div className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-1">
          {resumes.map((r) => (
            <div key={r.id} className="animate-rise flex w-64 shrink-0 snap-start flex-col rounded-2xl border border-black/[0.04] bg-white p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
              <button type="button" onClick={() => setOpen(r.id)} className="min-w-0 text-left">
                <span className="flex items-center gap-1.5 text-[11.5px] font-medium text-ink-3">
                  <Icon name="doc" className="size-3.5" />
                  {r.language === 'zh' ? t('d.lang.zh') : t('d.lang.en')}
                  {trackName(r) && <span>· {trackName(r)}</span>}
                </span>
                <span className="mt-1.5 block truncate text-[14px] font-semibold text-ink">{r.name || t('rl.untitled')}</span>
                <span className="block text-[12px] text-ink-3">{t('resumes.updated', { date: new Date(r.updatedAt).toLocaleDateString(locale || (lang === 'zh' ? 'zh-CN' : 'en-US')) })}</span>
              </button>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <button type="button" onClick={() => setOpen(r.id)} className={action}>
                  {t('resumes.edit')}
                </button>
                <button type="button" title={t('forge.openHint')} onClick={() => openForge(r.id)} className="rounded-full bg-ink px-2.5 py-1 text-[12px] font-medium text-white transition-colors hover:bg-black">
                  {t('forge.open')}
                </button>
                <button type="button" onClick={() => run(() => printResume(r, trackName(r)))} className={action}>
                  PDF
                </button>
                <button type="button" onClick={() => run(() => downloadDocx(r, trackName(r)))} className={action}>
                  Word
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {error && <p className="mt-2 text-[12.5px] text-[#a2524b]">{error}</p>}
      {open && <ResumeSheet resumeId={open} onClose={() => setOpen(null)} />}
    </section>
  )
}
