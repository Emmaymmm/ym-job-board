import { useEffect, useRef } from 'react'
import { useCareer } from '../../career/context'
import { errorText, useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { countryOf } from '../../lib/countries'
import { CodedError } from '../../lib/errors'
import { todayISO } from '../../lib/format'
import type { ResumeLang, ResumeVersion } from '../../lib/resumes'
import { applyQuick, makeTailoredCopy, tailorInputs } from '../../lib/tailor'
import { newAutoApply, type AutoApply } from '../../lib/autoApply'
import { Button, Spinner } from '../ui/Button'
import { Icon } from '../ui/Icon'
import type { StudioCtx } from './types'

/**
 * Runs the tailoring a one-tap request asked for: one Quick Tailor copy per chosen language,
 * each from its own base résumé, then hands the application to the user to review.
 * Renders nothing. Never submits anything.
 */
export function OneTapRunner({ ctx }: { ctx: StudioCtx }) {
  const { t, lang } = useI18n()
  const { library, setLibrary, agent } = useCareer()
  const { job, opp, studio, setStudio, updateJob, jd, langs, perLang, track, factLines, profileNotes, goto } = ctx
  const state = job.autoApply?.state
  const running = useRef(false)

  useEffect(() => {
    const request = job.autoApply
    if (request?.state !== 'tailoring' || running.current) return
    running.current = true
    void (async () => {
      const notes: string[] = []
      try {
        if (!jd.trim()) throw new CodedError('missing_jd')
        if (!langs.length) throw new Error(t('ot.noLang'))
        // Without a track (no JD analysis yet), use the first track that has a base for the first language.
        const trackId = track?.id ?? library.tracks.find((tr) => library.resumes.some((r) => r.kind === 'base' && !r.archived && r.trackId === tr.id && r.language === langs[0]))?.id
        const baseFor = (l: ResumeLang): ResumeVersion | undefined => {
          if (track) return perLang[l].base
          const bases = library.resumes.filter((r) => r.kind === 'base' && !r.archived && r.trackId === trackId && r.language === l).sort((a, b) => b.version - a.version)
          return bases.find((r) => r.id === studio.baseIds[l]) ?? bases[0]
        }
        const made: ResumeVersion[] = []
        for (const l of langs) {
          if (track && perLang[l].tailored) continue
          const base = baseFor(l)
          if (!base) {
            notes.push(t('ot.noBase', { lang: t(`d.lang.${l}` as MessageKey) }))
            continue
          }
          const version = library.resumes.filter((r) => r.kind === 'tailored' && r.applicationId === job.id && r.language === l).length + 1
          const copy = makeTailoredCopy(base, { company: job.company, role: job.role, country: countryOf(job), applicationId: job.id, opportunityId: opp?.id ?? job.opportunityId ?? '', market: job.market, version })
          const r = await agent.tailor({
            language: lang,
            profileNotes,
            facts: factLines,
            resumeLanguage: l,
            trackName: library.tracks.find((tr) => tr.id === trackId)?.name ?? '',
            job: { title: job.role, company: job.company, jd },
            ...tailorInputs(copy.sections),
          })
          made.push({ ...copy, sections: applyQuick(copy.sections, r) })
        }
        if (made.length) {
          setLibrary((lib) => ({ ...lib, resumes: [...lib.resumes, ...made] }))
          setStudio((s) => ({
            ...s,
            ...(trackId && !s.trackId ? { trackId } : {}),
            tailoredIds: { ...s.tailoredIds, ...Object.fromEntries(made.map((m) => [m.language, m.id])) },
            checklist: { ...s.checklist, resume_tailored: true },
          }))
        }
      } catch (e) {
        notes.push(errorText(e, t))
      }
      updateJob({ autoApply: { ...request, state: 'review', note: notes.join(' '), updatedAt: Date.now() } })
      goto('review')
      running.current = false
    })()
    // Runs when a request arrives; everything it reads is current at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])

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
              onClick={() => updateJob({ autoApply: newAutoApply(job.link, job.source) })}
            >
              {t('ot.start')}
            </Button>
            {!job.link.trim() && <p className="mt-2 text-[12.5px] text-ink-3">{t('ot.noLink')}</p>}
          </div>
        </>
      )}

      {a?.state === 'tailoring' && (
        <p className="flex items-center gap-2 text-[13px] text-ink-2">
          <Spinner />
          {t('ot.tailoring')}
        </p>
      )}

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
