import { useEffect, useRef, useState } from 'react'
import { useCareer } from '../../career/context'
import { useI18n, errorText } from '../../i18n/context'
import { countryOf } from '../../lib/countries'
import { CodedError } from '../../lib/errors'
import type { ResumeLang, ResumeVersion } from '../../lib/resumes'
import type { TailorResult } from '../../lib/schemas'
import { applyQuick, attachGuided, makeTailoredCopy, tailorInputs } from '../../lib/tailor'
import type { StudioCtx } from './types'

export type TailorKind = 'quick' | 'guided'

/**
 * Tailoring one language's résumé. Always on a tailored copy made from that language's own
 * base; the base is never edited and nothing is translated between languages.
 */
export function useTailor(ctx: Omit<StudioCtx, 'tailorLang' | 'autoTailor'>) {
  const { t, lang } = useI18n()
  const { setLibrary, library, agent, mode } = useCareer()
  const { job, opp, track, jd, factLines, profileNotes, setStudio, perLang } = ctx

  /** The tailored copy for this application and language, creating it from the base if needed. */
  const ensureCopy = (l: ResumeLang): ResumeVersion => {
    const { tailored, base } = perLang[l]
    if (tailored) return tailored
    if (!base) throw new CodedError('missing_resume')
    const version = library.resumes.filter((r) => r.kind === 'tailored' && r.applicationId === job.id && r.language === l).length + 1
    const copy = makeTailoredCopy(base, { company: job.company, role: job.role, country: countryOf(job), applicationId: job.id, opportunityId: opp?.id ?? job.opportunityId ?? '', market: job.market, version })
    setLibrary((x) => ({ ...x, resumes: [...x.resumes, copy] }))
    setStudio((s) => ({ ...s, tailoredIds: { ...s.tailoredIds, [l]: copy.id } }))
    return copy
  }

  const tailorLang = async (l: ResumeLang, kind: TailorKind): Promise<TailorResult> => {
    if (!jd.trim()) throw new CodedError('missing_jd')
    const copy = ensureCopy(l)
    const r = await agent.tailor({
      language: lang,
      profileNotes,
      facts: factLines,
      resumeLanguage: copy.language,
      trackName: track?.name ?? '',
      job: { title: job.role, company: job.company, jd },
      ...tailorInputs(copy.sections),
    })
    const engine = mode === 'claude' ? 'ai' : 'demo'
    setLibrary((x) => ({ ...x, resumes: x.resumes.map((v) => (v.id === copy.id ? { ...v, sections: kind === 'quick' ? applyQuick(v.sections, r) : attachGuided(v.sections, r, engine), updatedAt: Date.now() } : v)) }))
    setStudio((s) => ({ ...s, checklist: { ...s.checklist, resume_tailored: true } }))
    return r
  }

  return { tailorLang, errorOf: (e: unknown) => errorText(e, t) }
}

export interface AutoTailorState {
  running: ResumeLang | null
  done: ResumeLang[]
  /** Languages skipped because their base résumé is missing. */
  missing: ResumeLang[]
  error: string
}

/**
 * After the user approved the job: tailor every chosen language that has a base résumé, once.
 * Runs when the Studio opens with `studio.autoTailor` set; the flag is cleared afterwards.
 */
export function useAutoTailor(ctx: Omit<StudioCtx, 'tailorLang' | 'autoTailor'>, tailorLang: (l: ResumeLang, kind: TailorKind) => Promise<TailorResult>, errorOf: (e: unknown) => string): AutoTailorState {
  const { mode } = useCareer()
  const { studio, langs, perLang, jd, setStudio } = ctx
  const [state, setState] = useState<AutoTailorState>({ running: null, done: [], missing: [], error: '' })
  const started = useRef(false)
  const ready = studio.autoTailor && mode !== 'loading' && langs.length > 0 && !!jd.trim()
  // Re-check when a base résumé is added or the language choice changes.
  const key = `${ready}:${langs.map((l) => `${l}${perLang[l].base ? 1 : 0}`).join(',')}`

  useEffect(() => {
    if (!ready || started.current) return
    started.current = true
    const todo = langs.filter((l) => perLang[l].base && !perLang[l].tailored)
    const missing = langs.filter((l) => !perLang[l].base && !perLang[l].tailored)
    void (async () => {
      const done: ResumeLang[] = []
      let error = ''
      for (const l of todo) {
        setState({ running: l, done: [...done], missing, error: '' })
        try {
          await tailorLang(l, 'quick')
          done.push(l)
        } catch (e) {
          error = errorOf(e)
          break
        }
      }
      setState({ running: null, done, missing, error })
      // Only clear the approval once something was made, so a missing base can be added and it runs then.
      if (done.length || (!missing.length && !error)) setStudio((s) => ({ ...s, autoTailor: false, autoTailoredAt: Date.now() }))
      else started.current = false
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return state
}
