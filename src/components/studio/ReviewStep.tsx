import { useCareer } from '../../career/context'
import { useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { opportunityActions } from '../../lib/actions'
import { answerFor } from '../../lib/answers'
import { midSentence, formatRelativeDate, todayISO } from '../../lib/format'
import { allUnits, resumeStatus } from '../../lib/resumes'
import { kindLabel } from '../discover/labels'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Group } from '../ui/Sheet'
import { ResumeStatusTag } from '../resume/StateTag'
import type { StudioCtx } from './types'
import { OneTapPanel } from './OneTap'

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-11 items-center gap-4 border-b border-black/[0.05] px-4 py-2 last:border-0">
      <span className="w-32 shrink-0 text-[13px] text-ink-3">{label}</span>
      <span className="min-w-0 flex-1 text-[13.5px] text-ink">{children}</span>
    </div>
  )
}

/** Final Review. Opening the source and marking Applied are both manual, and separate. */
export function ReviewStep({ ctx }: { ctx: StudioCtx }) {
  const { t, locale } = useI18n()
  const { answers, facts, library } = useCareer()
  const { job, opp, studio, setStudio, updateJob, choice, langs, perLang, market, source, jd } = ctx
  // One résumé per chosen language (two with "both").
  const picked = langs.map((l) => ({ l, tailored: perLang[l].tailored, resume: perLang[l].tailored ?? perLang[l].base }))
  const missing = picked.filter((p) => !p.resume)
  const flagged = picked.reduce((n, p) => n + (p.resume ? allUnits(p.resume.sections).filter((u) => u.state === 'needs_review' || u.factChangedAt).length : 0), 0)
  const drafts = studio.materials.filter((m) => m.status === 'draft' && m.content.trim()).length
  const visa = opp?.visa ?? 'unknown'
  const applied = job.status !== 'wishlist' && job.status !== 'preparing'

  const open: string[] = [
    (!langs.length || missing.length > 0) && t('fr.noResume') + (missing.length && langs.length > 1 ? ` (${missing.map((p) => t(`d.lang.${p.l}` as MessageKey)).join(' / ')})` : ''),
    !jd.trim() && t('fr.noJd'),
    flagged > 0 && t('fr.needsReview', { n: flagged }),
    drafts > 0 && t('fr.drafts', { n: drafts }),
    market === 'cn' && visa === 'unknown' && t('fr.visaUnknown'),
    !answerFor(answers, 'salary', market) && t('fr.salary'),
    ...(studio.jdAnalysis?.unknowns.slice(0, 3) ?? []),
  ].filter((x): x is string => !!x)

  const action = opportunityActions({ source, sourceUrl: opp?.sourceUrl || job.link, company: job.company, title: job.role, market })

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-2">
        <Icon name={open.length ? 'warning' : 'check'} className="size-4 text-ink-2" />
        <h3 className="text-[17px] font-semibold text-ink">{open.length ? t('fr.open') : t('fr.ready')}</h3>
      </div>

      <Group>
        {(picked.length ? picked : [{ l: '', tailored: undefined, resume: undefined }]).map((p) => {
          const track = library.tracks.find((x) => x.id === p.resume?.trackId)
          return (
            <Row key={p.l || 'none'} label={picked.length > 1 ? `${t('fr.resume')} · ${t(`d.lang.${p.l}` as MessageKey)}` : t('fr.resume')}>
              {p.resume ? (
                <>
                  {track?.name} — {p.resume.language.toUpperCase()} — {t(p.tailored ? 'fr.tailored' : 'fr.base')}
                  <span className="block truncate text-[12px] text-ink-3">{p.resume.name}</span>
                </>
              ) : (
                <span className="text-ink-3">{t('fr.noResume')}</span>
              )}
            </Row>
          )
        })}
        <Row label={t('fr.language')}>{choice ? t(`d.lang.${choice}` as MessageKey) : '—'}</Row>
        <Row label={t('fr.resumeStatus')}>
          {picked.some((p) => p.resume) ? (
            <span className="flex flex-wrap gap-2">
              {picked.map((p) => p.resume && <ResumeStatusTag key={p.l} status={resumeStatus(p.resume, facts)} />)}
            </span>
          ) : (
            '—'
          )}
        </Row>
        <Row label={t('fr.materials')}>
          {studio.materials.length ? (
            <span className="flex flex-col">
              {studio.materials.map((m) => (
                <span key={m.id}>
                  {t(`mt.${m.type}` as MessageKey)}: <span className="text-ink-2">{m.content.trim() ? t(m.status === 'confirmed' ? 'cs.confirmed' : 'cs.draft') : '—'}</span>
                </span>
              ))}
            </span>
          ) : (
            <span className="text-ink-3">{t('fr.none')}</span>
          )}
        </Row>
        <Row label={t('fr.source')}>{opp?.sourceName || kindLabel(source, t)}</Row>
      </Group>

      {open.length > 0 && (
        <Group title={t('fr.open')}>
          {open.map((x, i) => (
            <div key={i} className="flex gap-2.5 border-b border-black/[0.05] px-4 py-2.5 text-[13px] text-ink last:border-0">
              <span className="mt-[8px] size-1 shrink-0 rounded-full bg-ink-3/60" />
              {x}
            </div>
          ))}
        </Group>
      )}

      {!applied || job.autoApply ? <OneTapPanel ctx={ctx} blocked={!langs.length || missing.length > 0 || !jd.trim()} /> : null}

      <div className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.05)]">
        <p className="text-[12.5px] leading-relaxed text-ink-3">{t('fr.manual')}</p>
        {studio.sourceOpenedAt > 0 && (
          <p className="text-[12.5px] text-ink-3">{t('fr.opened', { when: midSentence(formatRelativeDate(todayISO(new Date(studio.sourceOpenedAt)), t, locale)) })}</p>
        )}
        <div className="flex flex-wrap gap-2">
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
          {applied ? (
            <span className="inline-flex h-9 items-center gap-1.5 px-2 text-[13px] font-medium text-ink-2">
              <Icon name="check" className="size-4" />
              {t('fr.applied', { date: job.appliedDate || '—' })}
            </span>
          ) : (
            <Button
              variant="primary"
              icon="check"
              onClick={() => {
                if (!confirm(t('fr.markAppliedConfirm'))) return
                updateJob({ status: 'applied', appliedDate: job.appliedDate || todayISO(), studio: { ...studio, appliedAt: Date.now() } })
              }}
            >
              {t('fr.markApplied')}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
