import { useCareer } from '../career/context'
import { useI18n } from '../i18n/context'
import { openForge } from '../lib/forge'
import { Icon } from './ui/Icon'

/** Dashboard strip of résumés: click one to open it in the A4 editor. */
export function ResumesSummary({ onViewAll }: { onViewAll: () => void }) {
  const { t, locale } = useI18n()
  const { library } = useCareer()
  const latest = (r: (typeof library.resumes)[number]) => Math.max(r.updatedAt, r.forgeUpdatedAt ?? 0)
  const resumes = library.resumes.filter((r) => r.kind === 'base' && !r.archived).sort((a, b) => latest(b) - latest(a))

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
            <button
              key={r.id}
              type="button"
              onClick={() => openForge(r.id)}
              className="animate-rise flex w-64 shrink-0 snap-start flex-col rounded-2xl border border-black/[0.04] bg-white p-3.5 text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-all hover:-translate-y-0.5 hover:shadow-[0_8px_24px_-6px_rgba(0,0,0,0.08)]"
            >
              <span className="flex items-center gap-1.5 text-[11.5px] font-medium text-ink-3">
                <Icon name="doc" className="size-3.5" />
                {r.language === 'zh' ? t('d.lang.zh') : t('d.lang.en')}
              </span>
              <span className="mt-1.5 block truncate text-[14px] font-semibold text-ink">{r.name || t('rl.untitled')}</span>
              <span className="block text-[12px] text-ink-3">{t('resumes.updated', { date: new Date(latest(r)).toLocaleDateString(locale) })}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
