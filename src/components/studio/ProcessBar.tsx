import { useCareer } from '../../career/context'
import { useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { opportunityActions } from '../../lib/actions'
import { answerFor } from '../../lib/answers'
import { cn, formatRelativeDate, midSentence, todayISO } from '../../lib/format'
import { allUnits } from '../../lib/resumes'
import { STAGE_META } from '../../lib/stages'
import type { StageId } from '../../types/job'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { OneTapPanel } from './OneTap'
import type { StudioCtx } from './types'

const AFTER: StageId[] = ['oa', 'interviewing', 'offer', 'rejected']

/** Where this application is (0 JD · 1 résumé · 2 apply · 3 applied · 4 interview/result). */
function processStage(ctx: Pick<StudioCtx, 'job' | 'studio' | 'jd'>): number {
  const { job, studio, jd } = ctx
  if (AFTER.includes(job.status)) return 4
  if (job.status !== 'wishlist' && job.status !== 'preparing') return 3
  const a = job.autoApply?.state
  if (studio.resumeConfirmedAt > 0 || a === 'confirmed' || a === 'needs_you') return 2
  return jd.trim() ? 1 : 0
}

/**
 * The process bar at the top of an application: which step it is at, and the one thing to do
 * next (check the résumé, confirm one-tap, mark applied, move it on after applying).
 */
export function ProcessBar({ ctx }: { ctx: StudioCtx }) {
  const { t, lang, locale } = useI18n()
  const { answers } = useCareer()
  const { job, opp, studio, setStudio, updateJob, langs, perLang, market, source, jd, goto } = ctx
  const stage = processStage(ctx)
  const later = AFTER.includes(job.status) ? job.status : 'interviewing'
  const steps = [t('ap.jd'), t('ap.resume'), t('ap.apply'), t('ap.applied'), STAGE_META[later].label[lang]]
  const applied = stage >= 3
  const missing = langs.filter((l) => !perLang[l].tailored && !perLang[l].base)
  const blocked = !langs.length || missing.length > 0 || !jd.trim()
  const action = opportunityActions({ source, sourceUrl: opp?.sourceUrl || job.link, company: job.company, title: job.role, market })

  // Worth a look before applying; none of these stop anything.
  const flagged = langs.reduce((n, l) => {
    const r = perLang[l].tailored ?? perLang[l].base
    return n + (r ? allUnits(r.sections).filter((u) => u.state === 'needs_review' || u.factChangedAt).length : 0)
  }, 0)
  const notes = [
    flagged > 0 && t('fr.needsReview', { n: flagged }),
    market === 'cn' && (opp?.visa ?? 'unknown') === 'unknown' && t('fr.visaUnknown'),
    !answerFor(answers, 'salary', market) && t('fr.salary'),
  ].filter((x): x is string => !!x)

  const markApplied = () => {
    if (!confirm(t('fr.markAppliedConfirm'))) return
    updateJob({ status: 'applied', appliedDate: job.appliedDate || todayISO(), studio: { ...studio, appliedAt: Date.now() } })
  }

  return (
    <section id="studio-review" className="scroll-mt-4 rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.05)]">
      <p className="text-[12px] font-medium tracking-wide text-ink-3 uppercase">{t('ap.title')}</p>
      <ol className="mt-3 flex items-start">
        {steps.map((label, i) => {
          const done = i < stage
          const now = i === stage
          const bad = i === 4 && job.status === 'rejected'
          return (
            <li key={i} className="relative flex min-w-0 flex-1 flex-col items-center text-center">
              {i > 0 && <span className={cn('absolute top-[11px] right-1/2 h-[2px] w-full', i <= stage ? 'bg-ink' : 'bg-black/[0.08]')} />}
              <span
                className={cn(
                  'relative z-[1] flex size-6 items-center justify-center rounded-full text-[11px] font-semibold',
                  done ? 'bg-ink text-white' : now ? (bad ? 'bg-[#a2524b] text-white' : 'bg-[#0071e3] text-white ring-4 ring-[#0071e3]/15') : 'bg-[#f0f0f2] text-ink-3',
                )}
              >
                {done ? <Icon name="check" className="size-3.5" /> : i + 1}
              </span>
              <span className={cn('mt-1.5 px-0.5 text-[11px] leading-tight', now ? 'font-semibold text-ink' : done ? 'text-ink-2' : 'text-ink-3')}>{label}</span>
            </li>
          )
        })}
      </ol>

      <div className="mt-4 border-t border-black/[0.05] pt-3">
        <p className="text-[13.5px] font-medium text-ink">{t(`ap.next.${stage}` as MessageKey, { date: job.appliedDate || '—' })}</p>

        {stage === 0 && (
          <Button className="mt-2.5" icon="doc" onClick={() => goto('overview')}>
            {t('ap.addJd')}
          </Button>
        )}
        {stage === 1 && !job.autoApply && (
          <Button className="mt-2.5" variant="primary" icon="doc" onClick={() => goto('resume')}>
            {t('ap.toResume')}
          </Button>
        )}

        {!applied && job.autoApply && (
          <div className="mt-3">
            <OneTapPanel ctx={ctx} blocked={blocked} />
          </div>
        )}

        {stage === 2 && notes.length > 0 && (
          <ul className="mt-2 flex flex-col gap-1 text-[12.5px] text-ink-3">
            {notes.map((x, i) => (
              <li key={i} className="flex gap-2">
                <Icon name="warning" className="mt-0.5 size-3.5 shrink-0" />
                {x}
              </li>
            ))}
          </ul>
        )}

        {stage === 2 && !job.autoApply && (
          <div className="mt-3">
            <OneTapPanel ctx={ctx} blocked={blocked} />
          </div>
        )}

        {stage >= 1 && !applied && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <a
              href={action.open.href}
              target="_blank"
              rel="noreferrer"
              onClick={() => setStudio((s) => ({ ...s, sourceOpenedAt: Date.now() }))}
              className="inline-flex h-9 items-center gap-1 rounded-full bg-white px-4 text-[13px] font-medium text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.08)] hover:bg-[#fafafa]"
            >
              {t(action.open.label)}
              <Icon name="arrowUpRight" className="size-3.5" />
            </a>
            <Button icon="check" onClick={markApplied}>
              {t('fr.markApplied')}
            </Button>
            {studio.sourceOpenedAt > 0 && (
              <span className="text-[12px] text-ink-3">{t('fr.opened', { when: midSentence(formatRelativeDate(todayISO(new Date(studio.sourceOpenedAt)), t, locale)) })}</span>
            )}
          </div>
        )}

        {applied && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <span className="w-full text-[12px] text-ink-3">{t('ap.moveOn')}</span>
            {(['applied', ...AFTER] as StageId[]).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={job.status === s}
                onClick={() => updateJob({ status: s })}
                className={cn('inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium', job.status === s ? 'bg-ink text-white' : 'bg-black/[0.045] text-ink-2 hover:text-ink')}
              >
                <span className={cn('size-1.5 rounded-full', STAGE_META[s].dot)} />
                {STAGE_META[s].label[lang]}
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
