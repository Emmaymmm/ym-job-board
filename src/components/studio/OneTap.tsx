import { useEffect } from 'react'
import { useCareer } from '../../career/context'
import { useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { todayISO } from '../../lib/format'
import { newAutoApply, withPositionIds, type AutoApply } from '../../lib/autoApply'
import { makeTailoredCopy, tailorInputs } from '../../lib/tailor'
import { Button, Spinner } from '../ui/Button'
import { Icon } from '../ui/Icon'
import type { StudioCtx } from './types'

/**
 * Follows a one-tap request through the Studio's automatic tailoring (studio.autoTailor),
 * then hands the application to the user to check and confirm. Renders nothing; never submits.
 */
export function OneTapRunner({ ctx }: { ctx: StudioCtx }) {
  const { t } = useI18n()
  const { mode } = useCareer()
  const { job, studio, setStudio, updateJob, jd, langs, perLang, autoTailor, goto, track } = ctx
  const a = job.autoApply
  const waiting = a?.state === 'tailoring'
  const untailored = langs.filter((l) => !perLang[l].tailored)
  const missing = untailored.filter((l) => !perLang[l].base)
  // Why tailoring can't go on by itself; the user sorts it out on Review.
  const stuck = !jd.trim() ? t('err.missing_jd') : !langs.length ? t('ot.noLang') : autoTailor.error || (missing.length && !untailored.some((l) => perLang[l].base) ? missing.map((l) => t('ot.noBase', { lang: t(`d.lang.${l}` as MessageKey) })).join(' ') : '')
  const finished = !studio.autoTailor && (studio.autoTailoredAt > 0 || !untailored.length)
  // Without an API key, Claude's scheduled run tailors instead (see lib/autoApply.ts).
  const byClaude = a?.tailorBy === 'claude' || (mode === 'demo' && a?.tailorBy !== 'app')
  const key = `${waiting}:${studio.autoTailor}:${finished}:${autoTailor.running ?? ''}:${stuck}:${mode}:${byClaude}:${!!a?.request}`

  useEffect(() => {
    if (!waiting || !a || mode === 'loading') return
    if (byClaude) {
      if (studio.autoTailor) setStudio((s) => ({ ...s, autoTailor: false }))
      if (finished && studio.autoTailoredAt > 0) return
      if (stuck) {
        updateJob({ autoApply: { ...a, state: 'review', note: stuck, updatedAt: Date.now() } })
        return goto('review')
      }
      if (!a.request) {
        const bases = Object.fromEntries(langs.flatMap((l) => (perLang[l].base ? [[l, perLang[l].base!.id]] : [])))
        // The run reads these lines; position ids still match the copy made from the same content.
        // Built from the copy the app will make (same content and line states as that copy).
        const linesOf = (b: NonNullable<(typeof perLang)['en']['base']>) =>
          tailorInputs(withPositionIds(makeTailoredCopy(b, { company: job.company, role: job.role, country: '', applicationId: job.id, opportunityId: '', market: job.market, version: 1 }).sections))
        const inputs = Object.fromEntries(langs.flatMap((l) => (perLang[l].base ? [[l, linesOf(perLang[l].base!)]] : [])))
        updateJob({ autoApply: { ...a, tailorBy: 'claude', request: { langs: langs.filter((l) => bases[l]), bases, trackId: track?.id ?? '', inputs }, note: '', updatedAt: Date.now() } })
      }
      return
    }
    // A request on an application that wasn't approved yet: approve tailoring now.
    if (!studio.autoTailor && !finished) return setStudio((s) => ({ ...s, autoTailor: true }))
    if (autoTailor.running) return
    if (finished || stuck) {
      updateJob({ autoApply: { ...a, state: 'review', note: finished ? '' : stuck, updatedAt: Date.now() } })
      goto('review')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return null
}

/** The one-tap block on Review: ask, confirm, see where it is. */
export function OneTapPanel({ ctx, blocked }: { ctx: StudioCtx; blocked: boolean }) {
  const { t } = useI18n()
  const { job, updateJob, studio } = ctx
  const a = job.autoApply
  const set = (patch: Partial<AutoApply>) => a && updateJob({ autoApply: { ...a, ...patch, updatedAt: Date.now() } })
  const you = a?.submitBy === 'you'
  const siteName = a ? t(`ot.site.${a.site}` as MessageKey) : ''

  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-[#0071e3]/[0.06] p-4 shadow-[0_0_0_1px_rgba(0,113,227,0.15)]">
      <div className="flex items-center gap-2">
        <Icon name="sparkles" className="size-4 text-[#0071e3]" />
        <h4 className="text-[15px] font-semibold text-ink">{t('ot.title')}</h4>
      </div>

      {!a && (
        <>
          <p className="text-[13px] leading-relaxed text-ink-2">{t('ot.intro')}</p>
          <div>
            <Button
              variant="primary"
              icon="sparkles"
              disabled={!job.link.trim()}
              onClick={() => {
                updateJob({ autoApply: newAutoApply(job.link, job.source) })
                ctx.setStudio((s) => ({ ...s, autoTailor: true }))
              }}
            >
              {t('ot.start')}
            </Button>
            {!job.link.trim() && <p className="mt-2 text-[12.5px] text-ink-3">{t('ot.noLink')}</p>}
          </div>
        </>
      )}

      {a?.state === 'tailoring' &&
        (a.tailorBy === 'claude' ? (
          <p className="flex items-start gap-2 text-[13px] leading-relaxed text-ink-2">
            <Icon name="clock" className="mt-0.5 size-4 shrink-0 text-ink-3" />
            {t('ot.queuedForClaude')}
          </p>
        ) : (
          <p className="flex items-center gap-2 text-[13px] text-ink-2">
            <Spinner />
            {t('ot.tailoring')}
          </p>
        ))}

      {a?.state === 'review' && (
        <>
          {a.note && <p className="rounded-xl bg-white px-3 py-2 text-[12.5px] text-ink-2">{a.note}</p>}
          <p className="text-[13px] leading-relaxed text-ink-2">{t(you ? 'ot.reviewYou' : 'ot.reviewClaude', { site: siteName })}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" icon="check" disabled={blocked || !job.link.trim()} onClick={() => set({ state: 'confirmed', confirmedAt: Date.now(), note: '' })}>
              {t(you ? 'ot.confirmYou' : 'ot.confirmClaude')}
            </Button>
            <Button onClick={() => ctx.goto('resume')}>{t('ot.viewResume')}</Button>
          </div>
          {blocked && <p className="text-[12.5px] text-ink-3">{t('ot.blocked')}</p>}
        </>
      )}

      {a?.state === 'confirmed' && (
        <>
          <p className="text-[13px] leading-relaxed text-ink-2">{t(you ? 'ot.confirmedYou' : 'ot.confirmedClaude', { site: siteName })}</p>
          <div>
            <Button onClick={() => set({ state: 'review', confirmedAt: 0 })}>{t('ot.undo')}</Button>
          </div>
        </>
      )}

      {a?.state === 'needs_you' && (
        <>
          <p className="text-[13px] leading-relaxed text-ink-2">{a.note || t('ot.needsYou')}</p>
          <div className="flex flex-wrap gap-2">
            <a href={job.link} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1 rounded-full bg-white px-4 text-[13px] font-medium text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.08)]">
              {t('ot.openSite', { site: siteName })}
              <Icon name="arrowUpRight" className="size-3.5" />
            </a>
            <Button
              variant="primary"
              icon="check"
              onClick={() =>
                updateJob({
                  status: 'applied',
                  appliedDate: job.appliedDate || todayISO(),
                  studio: { ...studio, appliedAt: Date.now() },
                  autoApply: { ...a, state: 'submitted', submittedAt: Date.now(), updatedAt: Date.now() },
                })
              }
            >
              {t('ot.iSubmitted')}
            </Button>
          </div>
        </>
      )}

      {a?.state === 'submitted' && (
        <p className="flex items-center gap-2 text-[13px] font-medium text-ink-2">
          <Icon name="check" className="size-4" />
          {t('ot.submitted', { date: job.appliedDate || '—' })}
        </p>
      )}
    </div>
  )
}
