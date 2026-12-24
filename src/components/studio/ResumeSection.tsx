import { useState, type ReactNode } from 'react'
import { useCareer } from '../../career/context'
import { useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { newAutoApply } from '../../lib/autoApply'
import { openForge } from '../../lib/forge'
import { cn } from '../../lib/format'
import type { ResumeLang, ResumeVersion } from '../../lib/resumes'
import type { StudioLanguage } from '../../lib/studio'
import { ResumePreview } from '../resume/ResumePreview'
import { Button, Spinner } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Segmented } from '../ui/Segmented'
import { MissingBase } from './OverviewStep'
import { ResumeStep } from './ResumeStep'
import type { StudioCtx } from './types'

const card = 'rounded-2xl bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.04)]'

/**
 * Résumé: pick the application language, then either send the current résumé as it is or have it
 * tailored to this JD, preview it, and say it's OK.
 */
export function ResumeSection({ ctx, langNote }: { ctx: StudioCtx; langNote: ReactNode }) {
  const { t } = useI18n()
  const { mode } = useCareer()
  const { job, studio, setStudio, updateJob, choice, langs, perLang, track, autoTailor } = ctx
  const anyTailored = langs.some((l) => perLang[l].tailored)
  const tailoring = !!autoTailor.running || studio.autoTailor || job.autoApply?.state === 'tailoring'
  const [how, setHow] = useState<'base' | 'tailor'>(anyTailored || tailoring ? 'tailor' : 'base')
  const [preview, setPreview] = useState<ResumeVersion | null>(null)
  // The line-by-line editor is long on a phone; it opens on request.
  const [detail, setDetail] = useState(false)
  const name = (l: ResumeLang) => t(`d.lang.${l}` as MessageKey)
  const ready = langs.length > 0 && langs.every((l) => (how === 'base' ? perLang[l].base : perLang[l].tailored ?? perLang[l].base))
  const confirmed = studio.resumeConfirmedAt > 0

  const startTailor = () => {
    // Without an API key the app can only reorder; Claude's hourly run does the real rewrite.
    if (mode !== 'claude' && job.link.trim() && !job.autoApply) {
      updateJob({ autoApply: newAutoApply(job.link, job.source) })
      return setStudio((s) => ({ ...s, autoTailor: true }))
    }
    setStudio((s) => ({ ...s, autoTailor: true }))
  }

  const confirm_ = () => {
    // "Use my current résumé" with a tailored copy around: the copy stays in the library, unlinked.
    if (how === 'base' && anyTailored) {
      if (!confirm(t('rs.useBaseConfirm'))) return
      return setStudio((s) => ({ ...s, tailoredIds: {}, tailoredResumeId: '', resumeConfirmedAt: Date.now(), checklist: { ...s.checklist, resume_selected: true } }))
    }
    setStudio((s) => ({ ...s, resumeConfirmedAt: Date.now(), checklist: { ...s.checklist, resume_selected: true, ...(how === 'tailor' ? { resume_tailored: true } : {}) } }))
  }

  return (
    <div className="flex flex-col gap-3">
      <div className={`${card} px-4 py-3`}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="text-[13px] font-medium text-ink">{t('st.lang')}</span>
          <Segmented<StudioLanguage>
            label={t('st.lang')}
            size="sm"
            value={choice || ('' as StudioLanguage)}
            onChange={(l) => setStudio((s) => ({ ...s, language: l, languageSet: true, resumeConfirmedAt: 0 }))}
            options={[
              { value: 'en', label: t('d.lang.enOnly') },
              { value: 'zh', label: t('d.lang.zhOnly') },
              { value: 'both', label: t('d.lang.both') },
            ]}
          />
        </div>
        <p className="mt-1.5 text-[12px] leading-relaxed break-words text-ink-3">{langNote}</p>
      </div>

      {langs.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          {(['base', 'tailor'] as const).map((h) => (
            <button
              key={h}
              type="button"
              aria-pressed={how === h}
              onClick={() => {
                setHow(h)
                if (h !== how) setStudio((s) => ({ ...s, resumeConfirmedAt: 0 }))
              }}
              className={cn(
                'flex items-start gap-3 rounded-2xl bg-white p-3.5 text-left transition-shadow',
                how === h ? 'shadow-[0_0_0_2px_#0071e3]' : 'shadow-[0_0_0_1px_rgba(0,0,0,0.06)] hover:shadow-[0_0_0_1px_rgba(0,0,0,0.12)]',
              )}
            >
              <span className={cn('mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border', how === h ? 'border-[#0071e3] bg-[#0071e3]' : 'border-black/20')}>
                {how === h && <span className="size-1.5 rounded-full bg-white" />}
              </span>
              <span className="min-w-0">
                <span className="block text-[14px] font-semibold text-ink">{t(h === 'base' ? 'rs.useBase' : 'rs.tailor')}</span>
                <span className="mt-0.5 block text-[12.5px] leading-relaxed text-ink-3">{t(h === 'base' ? 'rs.useBaseHint' : 'rs.tailorHint')}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      {how === 'base' &&
        langs.map((l) => {
          const b = perLang[l].base
          return (
            <div key={l} className={card}>
              {b ? (
                <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    {langs.length > 1 && <span className="block text-[11.5px] font-medium text-ink-3">{name(l)}</span>}
                    <span className="block truncate text-[13.5px] text-ink">{b.name}</span>
                  </span>
                  <Button icon="doc" onClick={() => setPreview(b)}>
                    {t('re.preview')}
                  </Button>
                </div>
              ) : (
                <MissingBase lang={l} track={track?.name} onCreate={ctx.onOpenLibrary} />
              )}
            </div>
          )
        })}

      {how === 'tailor' && (
        <>
          <TailorProgress ctx={ctx} />
          {!anyTailored && !tailoring && (
            <div className={`${card} flex flex-wrap items-center gap-3 px-4 py-3`}>
              <span className="min-w-0 flex-1 text-[12.5px] leading-relaxed text-ink-3">{t(mode === 'claude' ? 'rs.startHint' : 'rs.startHintClaude')}</span>
              <Button variant="primary" icon="sparkles" disabled={!ctx.jd.trim()} onClick={startTailor}>
                {t('rs.start')}
              </Button>
            </div>
          )}
          {langs.map((l) => {
            const r = perLang[l].tailored
            if (!r) return null
            return (
              <div key={l} className={`${card} flex flex-wrap items-center gap-2 px-4 py-3`}>
                <span className="min-w-0 flex-1">
                  {langs.length > 1 && <span className="block text-[11.5px] font-medium text-ink-3">{name(l)}</span>}
                  <span className="block truncate text-[13.5px] text-ink">{r.name}</span>
                  <span className="block text-[12px] text-ink-3">{t('st.baseUnchanged')}</span>
                </span>
                <Button icon="doc" onClick={() => setPreview(r)}>
                  {t('re.preview')}
                </Button>
                <Button icon="doc" title={t('forge.openHint')} onClick={() => openForge(r.id, job.id)}>
                  {t('forge.open')}
                </Button>
              </div>
            )
          })}
          {(anyTailored || mode === 'claude') && (
            <>
              <button type="button" onClick={() => setDetail((v) => !v)} aria-expanded={detail} className="flex items-center gap-1 px-1 text-[12.5px] font-medium text-[#0071e3]">
                {t(detail ? 'rs.hideDetail' : 'rs.detail')}
                <Icon name="chevronRight" className={`size-3.5 transition-transform ${detail ? 'rotate-90' : ''}`} />
              </button>
              {detail && <ResumeStep ctx={ctx} />}
            </>
          )}
        </>
      )}

      {langs.length > 0 && (
        <div className={`${card} flex flex-wrap items-center gap-3 px-4 py-3`}>
          {confirmed ? (
            <>
              <Icon name="check" className="size-4 text-[#2f7d4f]" />
              <span className="min-w-0 flex-1 text-[13.5px] font-medium text-ink">{t('rs.confirmed')}</span>
              <button type="button" onClick={() => setStudio((s) => ({ ...s, resumeConfirmedAt: 0 }))} className="text-[12.5px] font-medium text-[#0071e3]">
                {t('rs.change')}
              </button>
            </>
          ) : (
            <>
              <span className="min-w-0 flex-1 text-[12.5px] text-ink-3">{ready ? t('rs.confirmHint') : t(how === 'tailor' ? 'rs.notTailored' : 'rs.noBase')}</span>
              <Button variant="primary" icon="check" disabled={!ready} onClick={confirm_}>
                {t('rs.confirm')}
              </Button>
            </>
          )}
        </div>
      )}
      {preview && <ResumePreview resume={preview} onClose={() => setPreview(null)} />}
    </div>
  )
}

/** Progress of tailoring after the user asked for it (in the app, or queued for Claude's hourly run). */
function TailorProgress({ ctx }: { ctx: StudioCtx }) {
  const { t } = useI18n()
  const { studio, langs, perLang, autoTailor: a, jd, job } = ctx
  const name = (l: ResumeLang) => t(`d.lang.${l}` as MessageKey)
  const box = 'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-white px-4 py-3 text-[13px] shadow-[0_0_0_1px_rgba(0,0,0,0.04)]'
  const untailored = langs.filter((l) => !perLang[l].tailored)
  if (job.autoApply?.state === 'tailoring' && job.autoApply.tailorBy === 'claude')
    return (
      <p className={`${box} text-ink-2`}>
        <Icon name="clock" className="size-4 shrink-0 text-ink-3" />
        <span className="min-w-0 flex-1">{t('ot.queuedForClaude')}</span>
      </p>
    )
  if (a.running)
    return (
      <p className={box}>
        <Spinner className="text-ink-3" />
        <span className="text-ink">{t('at.running', { lang: name(a.running) })}</span>
      </p>
    )
  if (a.error) return <p className={`${box} text-[#a2524b]`}>{t('at.error', { error: a.error })}</p>
  if (studio.autoTailor) {
    if (!jd.trim()) return <p className={`${box} text-ink-2`}>{t('at.needJd')}</p>
    const missing = untailored.filter((l) => !perLang[l].base)
    if (missing.length) return <p className={`${box} text-[#a2524b]`}>{t('at.missing', { lang: missing.map(name).join(' / ') })}</p>
  }
  if (a.done.length)
    return (
      <p className={box}>
        <Icon name="check" className="size-4 text-ink-2" />
        <span className="min-w-0 flex-1 text-ink">{t('rs.tailored', { langs: a.done.map(name).join(' / ') })}</span>
      </p>
    )
  return null
}
