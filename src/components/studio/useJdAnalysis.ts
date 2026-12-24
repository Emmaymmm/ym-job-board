import { useEffect, useRef, useState } from 'react'
import { useCareer } from '../../career/context'
import { errorText, useI18n } from '../../i18n/context'
import type { StudioCtx } from './types'

export interface JdAnalysisRun {
  busy: boolean
  error: string
  analyze: () => Promise<void>
}

/**
 * Reads the JD against the user's facts. Runs by itself once the JD is there and nothing has been
 * analysed yet, so the fit shows up without a button. Without an API key it is the local matcher.
 */
export function useJdAnalysis(ctx: Pick<StudioCtx, 'studio' | 'setStudio' | 'job' | 'jd' | 'market' | 'source' | 'factLines' | 'profileNotes'>): JdAnalysisRun {
  const { t, lang } = useI18n()
  const { agent, mode, library, facts } = useCareer()
  const { studio, setStudio, job, jd, market, source, factLines, profileNotes } = ctx
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const tried = useRef('')

  const analyze = async () => {
    if (!jd.trim()) return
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

  const key = `${job.id}:${jd.trim().length}`
  useEffect(() => {
    // Wait until a real JD has been pasted (not half-typed) before reading it.
    if (mode === 'loading' || jd.trim().length < 80 || studio.jdAnalysis || busy || tried.current === key) return
    const timer = setTimeout(() => {
      tried.current = key
      void analyze()
    }, 1200)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, mode, !!studio.jdAnalysis])

  return { busy, error, analyze }
}
