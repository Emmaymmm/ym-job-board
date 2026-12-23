import { countryOf } from '../../lib/countries'
import { useState } from 'react'
import { useCareer } from '../../career/context'
import { errorText, useI18n } from '../../i18n/context'
import { CodedError } from '../../lib/errors'
import type { MessageKey } from '../../i18n/en'
import { factLine } from '../../lib/careerFacts'
import { addUnitForFact, ENTRY_SECTIONS, mapUnit, newUnit, reorderEntries, type ResumeSections, type ResumeUnit, type ResumeVersion } from '../../lib/resumes'
import type { TailorResult } from '../../lib/schemas'
import { applyQuick, attachGuided, makeTailoredCopy, pendingTailor, tailorInputs } from '../../lib/tailor'
import { Button, Spinner } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { ResumeEditor } from '../resume/ResumeEditor'
import { ResumePreview } from '../resume/ResumePreview'
import { openForge } from '../../lib/forge'
import type { StudioCtx } from './types'

export function ResumeStep({ ctx }: { ctx: StudioCtx }) {
  const { t, lang } = useI18n()
  const { library, setLibrary, agent, mode, facts } = useCareer()
  const { job, opp, base, tailored, track, setStudio, jd, factLines } = ctx
  const [busy, setBusy] = useState<'quick' | 'guided' | null>(null)
  const [error, setError] = useState('')
  const [result, setResult] = useState<(TailorResult & { mode: 'quick' | 'guided' }) | null>(null)
  const [preview, setPreview] = useState<ResumeVersion | null>(null)

  const updateResume = (id: string, fn: (r: ResumeVersion) => ResumeVersion) => setLibrary((l) => ({ ...l, resumes: l.resumes.map((r) => (r.id === id ? fn(r) : r)) }))

  // An existing tailored copy stays usable even if its base was archived or the track has no base now.
  if (!base && !tailored) return <p className="rounded-2xl bg-white px-4 py-6 text-center text-[13px] text-ink-3 shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">{t('st.needBase')}</p>

  /** The tailored copy for this application, creating it from the base if needed. The base is never edited. */
  const ensureCopy = (): ResumeVersion => {
    if (tailored) return tailored
    if (!base) throw new CodedError('missing_resume')
    const version = library.resumes.filter((r) => r.kind === 'tailored' && r.applicationId === job.id).length + 1
    const copy = makeTailoredCopy(base, { company: job.company, role: job.role, country: countryOf(job), applicationId: job.id, opportunityId: opp?.id ?? job.opportunityId ?? '', market: job.market, version })
    setLibrary((l) => ({ ...l, resumes: [...l.resumes, copy] }))
    setStudio((s) => ({ ...s, tailoredResumeId: copy.id }))
    return copy
  }

  const tailor = async (kind: 'quick' | 'guided') => {
    if (!jd.trim()) return setError(t('err.missing_jd'))
    setBusy(kind)
    setError('')
    try {
      const copy = ensureCopy()
      const r = await agent.tailor({
        language: lang,
        profileNotes: ctx.profileNotes,
        facts: factLines,
        resumeLanguage: copy.language,
        trackName: track?.name ?? '',
        job: { title: job.role, company: job.company, jd },
        ...tailorInputs(copy.sections),
      })
      const engine = mode === 'claude' ? 'ai' : 'demo'
      updateResume(copy.id, (x) => ({ ...x, sections: kind === 'quick' ? applyQuick(x.sections, r) : attachGuided(x.sections, r, engine), updatedAt: Date.now() }))
      setResult({ ...r, mode: kind })
      setStudio((s) => ({ ...s, checklist: { ...s.checklist, resume_tailored: true } }))
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setBusy(null)
    }
  }

  const applyToBase = (unit: ResumeUnit) => {
    // The copy's own base, which may differ from the base currently selected.
    const baseResume = library.resumes.find((r) => r.id === tailored?.baseResumeId) ?? base
    if (!baseResume || !confirm(t('re.applyToBaseConfirm', { name: baseResume.name }))) return
    updateResume(baseResume.id, (b) => ({ ...b, sections: mapUnit(b.sections, unit.originId, (u) => ({ ...u, text: unit.text, suggestion: null, updatedAt: Date.now() })), updatedAt: Date.now() }))
  }

  const orderNames = (ids: string[], key: 'experience' | 'projects') => ids.map((id) => tailored?.sections[key].find((e) => e.id === id)?.heading).filter(Boolean).join(' → ')

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <TailorCard title={t('st.quick')} hint={t('st.quickHint')} loading={busy === 'quick'} disabled={!!busy} onClick={() => void tailor('quick')} />
        <TailorCard title={t('st.guided')} hint={t('st.guidedHint')} loading={busy === 'guided'} disabled={!!busy} onClick={() => void tailor('guided')} />
      </div>
      {mode === 'demo' && <p className="text-[12px] text-ink-3">{t('st.demoTailor')}</p>}
      {busy && (
        <p className="flex items-center gap-2 text-[13px] text-ink-2">
          <Spinner className="text-ink-3" />
          {t('st.tailoring')}
        </p>
      )}
      {error && <p className="text-[13px] text-[#a2524b]">{error}</p>}

      {!tailored ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
          <span className="min-w-0 flex-1 text-[13.5px] text-ink">
            {base!.name}
            <span className="ml-2 text-[12px] text-ink-3">{t('st.usingBase')}</span>
          </span>
          <Button icon="doc" onClick={() => setPreview(base!)}>
            {t('re.preview')}
          </Button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13.5px] font-medium text-ink">{t('st.tailoredCopy', { name: tailored.name })}</span>
              <span className="block text-[12px] text-ink-3">{t('st.baseUnchanged')}</span>
            </span>
            <Button icon="doc" onClick={() => setPreview(tailored)}>
              {t('re.preview')}
            </Button>
            <Button variant="primary" icon="doc" title={t('forge.openHint')} onClick={() => openForge(tailored.id, job.id)}>
              {t('forge.open')}
            </Button>
          </div>

          {result && (
            <div className="rounded-2xl bg-white px-4 py-3 shadow-[0_0_0_1px_rgba(0,0,0,0.06)]">
              <p className="text-[12px] font-medium text-ink-3">{t('st.strategy')}</p>
              <p className="mt-0.5 text-[13.5px] leading-relaxed text-ink">{result.strategy}</p>
              {result.mode === 'guided' && (result.experienceOrder.length > 1 || result.projectOrder.length > 1) && (
                <div className="mt-2 text-[12.5px] text-ink-2">
                  <p>
                    {t('st.order')}: {[orderNames(result.experienceOrder, 'experience'), orderNames(result.projectOrder, 'projects')].filter(Boolean).join(' · ')}
                  </p>
                  <button
                    type="button"
                    onClick={() => updateResume(tailored.id, (x) => ({ ...x, sections: { ...x.sections, experience: reorderEntries(x.sections.experience, result.experienceOrder), projects: reorderEntries(x.sections.projects, result.projectOrder) } }))}
                    className="mt-1 font-medium text-[#0071e3]"
                  >
                    {t('st.applyOrder')}
                  </button>
                </div>
              )}
              {result.deemphasize.length > 0 && (
                <div className="mt-2">
                  <p className="text-[12px] font-medium text-ink-3">{t('st.deemphasize')}</p>
                  {result.deemphasize.map((d) => {
                    const u = unitText(tailored.sections, d.unitId)
                    return u ? (
                      <p key={d.unitId} className="text-[12.5px] text-ink-2">
                        “{u}” — {d.reason}
                      </p>
                    ) : null
                  })}
                </div>
              )}
              {result.missingFacts.length > 0 && (
                <div className="mt-2">
                  <p className="text-[12px] font-medium text-ink-3">{t('st.missingFacts')}</p>
                  {result.missingFacts.map((m) => {
                    const f = facts.find((x) => x.id === m.factId)
                    if (!f) return null
                    return (
                      <div key={m.factId} className="mt-1 flex flex-wrap items-baseline gap-x-3 text-[12.5px]">
                        <span className="text-ink">{f.text}</span>
                        <span className="text-ink-3">{m.reason}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            // Native wording for this résumé's language, as a draft.
                            let text = ''
                            try {
                              text = (await agent.draftUnit({ language: tailored.language, section: f.category, facts: [factLine(f)], trackName: track?.name ?? '' })).text
                            } catch {
                              // Demo mode can't write across languages: add an empty draft linked to the fact.
                            }
                            updateResume(tailored.id, (x) => ({ ...x, sections: addUnitForFact(x.sections, f, newUnit(text, 'draft', [f.id])) }))
                            setResult((r) => r && { ...r, missingFacts: r.missingFacts.filter((y) => y.factId !== m.factId) })
                          }}
                          className="font-medium text-[#0071e3]"
                        >
                          {t('st.addToResume')}
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          <GuidedReview resume={tailored} onChange={(fn) => updateResume(tailored.id, fn)} job={{ title: job.role, jd }} />

          <ResumeEditor resume={tailored} onChange={(fn) => updateResume(tailored.id, fn)} job={{ title: job.role, jd }} context={`${job.company} — ${job.role}`} onApplyToBase={applyToBase} />
        </>
      )}
      {preview && <ResumePreview resume={preview} onClose={() => setPreview(null)} />}
    </div>
  )
}

const unitText = (s: ResumeSections, unitId: string) => [s.summary, ...ENTRY_SECTIONS.flatMap((k) => s[k].flatMap((e) => e.units)), ...s.skills].find((u) => u.id === unitId)?.text

function TailorCard({ title, hint, loading, disabled, onClick }: { title: string; hint: string; loading: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex flex-col items-start rounded-2xl bg-white p-4 text-left shadow-[0_0_0_1px_rgba(0,0,0,0.05)] transition-shadow hover:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.12)] disabled:opacity-60"
    >
      <span className="flex items-center gap-2 text-[14.5px] font-semibold text-ink">
        {loading ? <Spinner className="text-ink-3" /> : <Icon name="sparkles" className="size-4 text-ink-2" />}
        {title}
      </span>
      <span className="mt-1 text-[12.5px] leading-relaxed text-ink-3">{hint}</span>
    </button>
  )
}

/** Guided Tailor: section by section, Current vs Suggested, with Accept / Edit / Reject / Regenerate. */
function GuidedReview({ resume, onChange, job }: { resume: ResumeVersion; onChange: (fn: (r: ResumeVersion) => ResumeVersion) => void; job: { title: string; jd: string } }) {
  const { t } = useI18n()
  const { agent, facts, mode } = useCareer()
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const [regen, setRegen] = useState<string | null>(null)
  const pending = pendingTailor(resume.sections)
  if (!pending.length) return null
  const update = (id: string, fn: (u: ResumeUnit) => ResumeUnit) => onChange((r) => ({ ...r, sections: mapUnit(r.sections, id, (u) => ({ ...fn(u), updatedAt: Date.now() })), updatedAt: Date.now() }))
  const sectionOf = (id: string) => {
    if (resume.sections.summary.id === id) return t('re.summary')
    for (const k of ENTRY_SECTIONS) {
      const e = resume.sections[k].find((x) => x.units.some((y) => y.id === id))
      if (e) return `${t(`re.${k}` as MessageKey)} · ${e.heading}`
    }
    return t('re.skills')
  }

  return (
    <div className="rounded-2xl bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.08)]">
      <p className="border-b border-black/[0.05] px-4 py-2.5 text-[13px] font-semibold text-ink">
        {t('st.guided')} · {pending.length}
      </p>
      {pending.map((u) => {
        const s = u.suggestion!
        return (
          <div key={u.id} className="border-b border-black/[0.05] px-4 py-3 last:border-0">
            <p className="text-[11.5px] font-medium text-ink-3">{sectionOf(u.id)}</p>
            <div className="mt-1.5 grid gap-3 md:grid-cols-2">
              <div>
                <p className="text-[11.5px] text-ink-3">{t('re.current')}</p>
                <p className="mt-0.5 text-[13px] leading-relaxed text-ink-2">{u.text}</p>
              </div>
              <div>
                <p className="text-[11.5px] text-ink-3">{t('re.suggested')}</p>
                {editing?.id === u.id ? (
                  <textarea autoFocus rows={3} value={editing.text} onChange={(e) => setEditing({ id: u.id, text: e.target.value })} className="mt-0.5 block w-full resize-y rounded-lg bg-[#f5f5f7] px-2.5 py-1.5 text-[13px] text-ink focus:bg-white focus:outline-none" />
                ) : (
                  <p className="mt-0.5 text-[13px] leading-relaxed text-ink">{s.text}</p>
                )}
              </div>
            </div>
            {s.reason && <p className="mt-1.5 text-[12px] text-ink-3">{t('re.why')}: {s.reason}</p>}
            {s.requirement && <p className="text-[12px] text-ink-3">{t('re.requirement')}: {s.requirement}</p>}
            <div className="mt-2 flex flex-wrap items-center gap-3">
              {editing?.id === u.id ? (
                <button
                  type="button"
                  onClick={() => {
                    update(u.id, (x) => ({ ...x, text: editing.text.trim(), state: 'confirmed', suggestion: null }))
                    setEditing(null)
                  }}
                  className="text-[12.5px] font-medium text-[#0071e3]"
                >
                  {t('re.save')}
                </button>
              ) : (
                <>
                  <button type="button" onClick={() => update(u.id, (x) => ({ ...x, text: s.text, state: 'confirmed', suggestion: null }))} className="text-[12.5px] font-medium text-[#0071e3]">
                    {t('re.accept')}
                  </button>
                  <button type="button" onClick={() => setEditing({ id: u.id, text: s.text })} className="text-[12.5px] font-medium text-ink-2 hover:text-ink">
                    {t('re.edit')}
                  </button>
                </>
              )}
              <button type="button" onClick={() => update(u.id, (x) => ({ ...x, suggestion: null }))} className="text-[12.5px] font-medium text-ink-3 hover:text-ink">
                {t('re.reject')}
              </button>
              <button
                type="button"
                disabled={regen === u.id}
                onClick={async () => {
                  setRegen(u.id)
                  try {
                    const r = await agent.optimize({ language: resume.language, section: 'experience', text: u.text, facts: facts.filter((f) => u.sourceFactIds.includes(f.id)).map(factLine), job })
                    update(u.id, (x) => ({ ...x, suggestion: { ...s, text: r.text, reason: r.reasons.join(' '), engine: mode === 'claude' ? 'ai' : 'demo', createdAt: Date.now() } }))
                  } finally {
                    setRegen(null)
                  }
                }}
                className="text-[12.5px] font-medium text-ink-3 hover:text-ink"
              >
                {t('re.regenerate')}
              </button>
              {regen === u.id && <Spinner className="size-3 text-ink-3" />}
            </div>
          </div>
        )
      })}
    </div>
  )
}
