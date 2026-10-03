import { useState } from 'react'
import { useCareer } from '../../career/context'
import { errorText, useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { Button, Spinner } from '../ui/Button'
import type { StudioCtx } from './types'

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null
  return (
    <div className="border-b border-black/[0.05] px-4 py-3 last:border-0">
      <p className="text-[12px] font-medium text-ink-3">{title}</p>
      <ul className="mt-1 flex flex-col gap-1 text-[13px] leading-relaxed text-ink">
        {items.map((x, i) => (
          <li key={i} className="flex gap-2">
            <span className="mt-[8px] size-1 shrink-0 rounded-full bg-ink-3/60" />
            <span>{x}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Requirement → evidence pairs. Missing evidence is shown as such, never as a weakness. */
function EvidenceList({ title, items }: { title: string; items: Array<{ requirement: string; evidence: string }> }) {
  const { t } = useI18n()
  if (!items.length) return null
  return (
    <div className="border-b border-black/[0.05] px-4 py-3 last:border-0">
      <p className="text-[12px] font-medium text-ink-3">{title}</p>
      <div className="mt-1.5 flex flex-col gap-2">
        {items.map((x, i) => (
          <div key={i} className="text-[13px] leading-relaxed">
            <p className="text-ink">{x.requirement}</p>
            {x.evidence && (
              <p className="text-ink-3">
                {t('jd.evidence')}: “{x.evidence}”
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

export function JdStep({ ctx }: { ctx: StudioCtx }) {
  const { t, lang } = useI18n()
  const { agent, mode, library, facts } = useCareer()
  const { studio, setStudio, job, opp, jd, market, source, factLines, profileNotes } = ctx
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const a = studio.jdAnalysis

  const analyze = async () => {
    setBusy(true)
    setError('')
    try {
      const r = await agent.analyzeJd({
        language: lang,
        profileNotes,
        facts: factLines,
        job: { title: job.role, company: job.company, market, location: job.location, source, jd },
        tracks: library.tracks.map(({ id, name, description }) => ({ id, name, description })),
      })
      // Keep only ids that exist — the model may not invent references.
      const known = new Set(facts.map((f) => f.id))
      const clean = { ...r, relevantFactIds: r.relevantFactIds.filter((id) => known.has(id)), suggestedTrackId: library.tracks.some((x) => x.id === r.suggestedTrackId) ? r.suggestedTrackId : '' }
      setStudio((s) => ({ ...s, jdAnalysis: { ...clean, engine: mode === 'claude' ? 'ai' : 'demo', analyzedAt: Date.now() }, checklist: { ...s.checklist, jd_reviewed: true } }))
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setBusy(false)
    }
  }

  const relevant = a ? facts.filter((f) => a.relevantFactIds.includes(f.id)).map((f) => (f.subject ? `${f.subject}: ${f.text}` : f.text)) : []
  const trackName = a ? library.tracks.find((x) => x.id === a.suggestedTrackId)?.name : ''

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" icon="sparkles" loading={busy} disabled={!jd.trim()} onClick={() => void analyze()}>
          {a ? t('fit.reanalyze') : t('st.analyze')}
        </Button>
        {!jd.trim() && <span className="text-[12.5px] text-ink-3">{t('err.missing_jd')}</span>}
        {!factLines.length && <span className="text-[12.5px] text-ink-3">{t('err.missing_facts')}</span>}
      </div>
      {busy && (
        <p className="flex items-center gap-2 text-[13px] text-ink-2">
          <Spinner className="text-ink-3" />
          {t('st.analyzing')}
        </p>
      )}
      {error && <p className="text-[13px] text-[#a2524b]">{error}</p>}

      {!a && opp?.analysis && !busy && (
        <div className="overflow-hidden rounded-2xl bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
          <p className="border-b border-black/[0.05] px-4 py-2.5 text-[12px] text-ink-3">{t('st.fromDiscover')}</p>
          <List title={t('d.match.strong')} items={opp.analysis.strong} />
          <List title={t('d.match.partial')} items={opp.analysis.partial} />
          <List title={t('d.match.gaps')} items={opp.analysis.gaps} />
          <List title={t('d.match.unknowns')} items={opp.analysis.unknowns} />
        </div>
      )}

      {a && !busy && (
        <div className="overflow-hidden rounded-2xl bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
          <p className="border-b border-black/[0.05] px-4 py-2.5 text-[12px] text-ink-3">{a.engine === 'demo' ? t('st.demoJd') : t('st.aiJd')}</p>
          {a.roleSummary && <List title={t('jd.summary')} items={[a.roleSummary]} />}
          <List title={t('jd.responsibilities')} items={a.responsibilities} />
          <List title={t('jd.must')} items={a.mustHave} />
          <List title={t('jd.nice')} items={a.niceToHave} />
          {a.keywords.length > 0 && (
            <div className="border-b border-black/[0.05] px-4 py-3">
              <p className="text-[12px] font-medium text-ink-3">{t('jd.keywords')}</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {a.keywords.map((k) => (
                  <span key={k} className="rounded-full bg-black/[0.045] px-2.5 py-0.5 text-[12px] text-ink-2">
                    {k}
                  </span>
                ))}
              </div>
            </div>
          )}
          <List title={t('jd.priorities')} items={a.priorities} />
          <EvidenceList title={t('jd.strong')} items={a.strong} />
          <EvidenceList title={t('jd.partial')} items={a.partial} />
          <EvidenceList title={t('jd.gaps')} items={a.gaps.map((g) => ({ requirement: g.requirement, evidence: g.note }))} />
          <List title={t('jd.unknowns')} items={a.unknowns} />
          <List title={t('jd.facts')} items={relevant} />
          <List title={t('jd.projects')} items={a.relevantProjects} />
          {trackName && <List title={t('jd.track')} items={[`${trackName} — ${a.trackReason}`]} />}
          <List title={t('jd.lang')} items={[`${t(`d.lang.${a.suggestedLanguage}` as MessageKey)} — ${a.languageReason}`]} />
          <List title={t('jd.stories')} items={a.stories} />
          <List title={t('jd.questions')} items={a.interviewQuestions} />
        </div>
      )}
    </div>
  )
}
