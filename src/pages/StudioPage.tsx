import { useState } from 'react'
import { useCareer } from '../career/context'
import { JdStep } from '../components/studio/JdStep'
import { MaterialsStep } from '../components/studio/MaterialsStep'
import { OverviewStep } from '../components/studio/OverviewStep'
import { ResumeStep } from '../components/studio/ResumeStep'
import { ReviewStep } from '../components/studio/ReviewStep'
import { OneTapRunner } from '../components/studio/OneTap'
import type { LangResumes, StudioCtx, StudioStep } from '../components/studio/types'
import { useAutoTailor, useTailor } from '../components/studio/useTailor'
import { kindLabel } from '../components/discover/labels'
import { ProposalActions } from '../components/resume/ResumeEditor'
import { AiModeBadge } from '../components/ui/AiModeBadge'
import { useAssistant } from '../assistant/context'
import { Button, Spinner } from '../components/ui/Button'
import { Icon } from '../components/ui/Icon'
import { Segmented } from '../components/ui/Segmented'
import { errorText, useI18n } from '../i18n/context'
import type { MessageKey } from '../i18n/en'
import { opportunityActions } from '../lib/actions'
import { factLine, relevantFacts } from '../lib/careerFacts'
import { MARKETS } from '../lib/markets'
import { inferSource, suggestResumeLanguage, type Opportunity } from '../lib/opportunities'
import type { Profile } from '../types/job'
import { primaryBase, type ResumeLang } from '../lib/resumes'
import { STAGE_META } from '../lib/stages'
import { emptyStudio, langsOf, type StudioLanguage, type StudioState } from '../lib/studio'
import { CHINA, countryLabel, countryOf } from '../lib/countries'
import type { Job, JobInput } from '../types/job'

interface StudioPageProps {
  jobId: string
  jobs: Job[]
  updateJobWith: (id: string, fn: (job: Job) => Partial<JobInput>) => void
  opportunities: Opportunity[]
  setOpportunities: React.Dispatch<React.SetStateAction<Opportunity[]>>
  profile: Profile
  onBack: () => void
  onOpenLibrary: () => void
  /** Settings → Application Assistant (setup instructions when the extension isn't detected). */
  onOpenAssistant: () => void
}

const STEPS: StudioStep[] = ['overview', 'jd', 'resume', 'materials', 'review']

/**
 * Application Studio: one focused workspace per application. AI prepares;
 * the user reviews, opens the original posting, applies and marks Applied.
 */
export function StudioPage(props: StudioPageProps) {
  const { t } = useI18n()
  const job = props.jobs.find((j) => j.id === props.jobId)
  if (!job) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 pt-12 text-center sm:px-8">
        <p className="text-[14px] text-ink-2">{t('st.notFound')}</p>
        <Button className="mt-4" onClick={props.onBack}>
          {t('st.back')}
        </Button>
      </div>
    )
  }
  return <StudioWorkspace {...props} job={job} />
}

function StudioWorkspace({ job, updateJobWith, opportunities, setOpportunities, profile, onBack, onOpenLibrary, onOpenAssistant }: StudioPageProps & { job: Job }) {
  const assistant = useAssistant()
  const [assistNote, setAssistNote] = useState('')
  const { t, lang } = useI18n()
  const { library, facts } = useCareer()
  const [step, setStep] = useState<StudioStep>(job.autoApply ? 'review' : 'overview')
  const [viewLang, setViewLang] = useState<ResumeLang>('en')

  const opp = job.opportunityId ? opportunities.find((o) => o.id === job.opportunityId) : undefined
  const linkedDeleted = !!job.opportunityId && !opp
  const studio = job.studio ?? emptyStudio()
  const setStudio = (fn: (s: StudioState) => StudioState) => updateJobWith(job.id, (j) => ({ studio: fn(j.studio ?? emptyStudio()) }))
  const jd = opp ? opp.jd : job.jd
  const setJd = (value: string) => (opp ? setOpportunities((prev) => prev.map((o) => (o.id === opp.id ? { ...o, jd: value, updatedAt: Date.now() } : o))) : updateJobWith(job.id, () => ({ jd: value })))
  const market = job.market
  const source = opp?.source ?? inferSource(job.link, job.source)

  // Recommendation from the job's country and the JD's language. A choice the user made
  // (here, or on the opportunity in Discover) is kept and never changed automatically.
  const country = countryOf(job)
  const rec = suggestResumeLanguage(market, jd, country)
  const abroad = country ? country !== CHINA : market === 'my'
  const recReason = t(
    abroad ? (country ? 'st.reason.abroad' : 'st.reason.my') : !jd.trim() ? 'st.reason.noJd' : rec === 'zh' ? 'st.reason.zh' : rec === 'en' ? 'st.reason.cnEn' : 'st.reason.mixed',
    { country: countryLabel(country, lang) },
  )
  const oppChoice = opp?.resumeLanguageSet && opp.resumeLanguage !== 'undecided' ? opp.resumeLanguage : ''
  const manual = studio.languageSet || (!studio.language && !!oppChoice)
  const choice: StudioLanguage | '' = studio.language || oppChoice || (rec === 'undecided' ? '' : rec)
  const langs = langsOf(choice)
  const language: ResumeLang | '' = langs.includes(viewLang) ? viewLang : (langs[0] ?? '')

  // Track: the user's choice, else the JD analysis, else the track that has base résumés for the chosen languages.
  const hasBase = (trackId: string, l: ResumeLang) => library.resumes.some((r) => r.kind === 'base' && !r.archived && r.trackId === trackId && r.language === l)
  const fallbackTrack = [...library.tracks].sort((a, b) => langs.filter((l) => hasBase(b.id, l)).length - langs.filter((l) => hasBase(a.id, l)).length).find((x) => langs.some((l) => hasBase(x.id, l)))
  const track = library.tracks.find((x) => x.id === (studio.trackId || studio.jdAnalysis?.suggestedTrackId)) ?? fallbackTrack
  const resumesFor = (l: ResumeLang): LangResumes => {
    // The main base of this language comes first, whatever the track; then the track's other bases.
    const main = primaryBase(library, l)
    const bases = [
      ...(main ? [main] : []),
      ...library.resumes.filter((r) => r.kind === 'base' && !r.archived && r.trackId === track?.id && r.language === l && r.id !== main?.id).sort((a, b) => b.version - a.version),
    ]
    const base = bases.find((r) => r.id === (studio.baseIds[l] || studio.baseResumeId)) ?? bases[0]
    // Copies made before "both" existed are found through the old single id, if they're this language.
    const found = library.resumes.find((r) => r.id === (studio.tailoredIds[l] || studio.tailoredResumeId))
    // A copy made for another language or track doesn't apply to the current choice.
    const tailored = found && found.language === l && found.trackId === track?.id ? found : undefined
    return { bases, base, tailored }
  }
  const perLang = { en: resumesFor('en'), zh: resumesFor('zh') }
  const base = language ? perLang[language].base : undefined
  const tailored = language ? perLang[language].tailored : undefined

  // Focused context: only the facts relevant to this job.
  const relevant = relevantFacts(facts, `${job.role} ${jd}`, 25)
  const base0: Omit<StudioCtx, 'tailorLang' | 'autoTailor'> = {
    job,
    opp,
    studio,
    setStudio,
    updateJob: (patch) => updateJobWith(job.id, () => patch),
    jd,
    setJd,
    market,
    source,
    choice,
    langs,
    language,
    setViewLang,
    track,
    base,
    tailored,
    perLang,
    factLines: relevant.map(factLine),
    relevant,
    profileNotes: [profile.basics, profile.preferences].filter((x) => x.trim()).join('\n\n'),
    goto: setStep,
    onOpenLibrary,
  }
  const { tailorLang, errorOf } = useTailor(base0)
  const autoTailor = useAutoTailor(base0, tailorLang, errorOf)
  const ctx: StudioCtx = { ...base0, tailorLang, autoTailor }

  const action = opportunityActions({ source, sourceUrl: opp?.sourceUrl || job.link, company: job.company, title: job.role, market })
  const stage = STAGE_META[job.status]

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-6 pb-24 sm:px-8">
      <button type="button" onClick={onBack} className="flex items-center gap-1 text-[13px] font-medium text-ink-2 hover:text-ink">
        <Icon name="chevronLeft" className="size-4" />
        {t('st.back')}
      </button>

      {/* Header */}
      <div className="mt-4 flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-3 text-[13px] font-medium text-ink-3">
            {t('st.title')}
            <AiModeBadge />
          </p>
          <h2 className="mt-0.5 text-[28px] leading-tight font-bold tracking-[-0.03em] text-ink sm:text-[32px]">{job.role}</h2>
          <p className="mt-1 text-[15px] text-ink-2">{job.company}</p>
          <p className="mt-1.5 text-[12.5px] text-ink-3">
            {[job.location, MARKETS[market].label[lang], opp?.sourceName || kindLabel(source, t)].filter(Boolean).join('  ·  ')}
            <span className="ml-3 inline-flex items-center gap-1 text-ink-2">
              <span className={`size-1.5 rounded-full ${stage.dot}`} />
              {stage.label[lang]}
            </span>
          </p>
        </div>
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
        {(opp?.sourceUrl || job.link) && (
          <Button
            icon="clipboard"
            onClick={() => {
              // With the extension: open the posting; the side panel recognises this application there.
              if (!assistant.extension) return onOpenAssistant()
              window.open(opp?.sourceUrl || job.link, '_blank', 'noopener')
              setAssistNote(t(assistant.status === 'synced' ? 'aa.studioHint' : 'aa.studioSyncFirst'))
            }}
          >
            {t('aa.studioBtn')}
          </Button>
        )}
      </div>
      {assistNote && <p className="mt-2 text-[12.5px] text-ink-2">{assistNote}</p>}

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-white px-4 py-3 shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
        <span className="text-[13px] font-medium text-ink">{t('st.lang')}</span>
        <Segmented<StudioLanguage>
          label={t('st.lang')}
          size="sm"
          value={choice || ('' as StudioLanguage)}
          onChange={(l) => setStudio((s) => ({ ...s, language: l, languageSet: true }))}
          options={[
            { value: 'zh', label: t('d.lang.zhOnly') },
            { value: 'en', label: t('d.lang.enOnly') },
            { value: 'both', label: t('d.lang.both') },
          ]}
        />
        <span className="w-full min-w-0 text-[12.5px] break-words text-ink-3 sm:w-auto sm:flex-1">
          {manual ? (
            <>
              {t('st.langManual')}
              {rec !== 'undecided' && rec !== choice && (
                <span className="text-ink-2">
                  {' '}
                  {t('st.recLang', { lang: t(`d.lang.${rec}` as MessageKey) })} — {recReason}
                </span>
              )}
              {studio.languageSet && (
                <button type="button" onClick={() => setStudio((s) => ({ ...s, language: '', languageSet: false }))} className="ml-2 font-medium text-[#0071e3]">
                  {t('st.langAuto')}
                </button>
              )}
            </>
          ) : (
            <>
              {rec !== 'undecided' && <span className="text-ink-2">{t('st.recLang', { lang: t(`d.lang.${rec}` as MessageKey) })} — </span>}
              {rec === 'undecided' && !choice ? t('st.langUndecided') : recReason}
            </>
          )}
        </span>
      </div>

      <AutoTailorBar ctx={ctx} />

      {linkedDeleted && <p className="mt-3 text-[12.5px] text-ink-3">{t('st.linkedDeleted')}</p>}

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <main className="min-w-0">
          <div className="-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
            <Segmented<StudioStep> label={t('st.steps')} value={step} onChange={setStep} options={STEPS.map((s) => ({ value: s, label: t(`st.tab.${s}` as MessageKey) }))} />
          </div>
          <div className="mt-5">
            <OneTapRunner ctx={ctx} />
            {step === 'overview' && <OverviewStep ctx={ctx} />}
            {step === 'jd' && <JdStep ctx={ctx} />}
            {step === 'resume' && <ResumeStep ctx={ctx} />}
            {step === 'materials' && <MaterialsStep ctx={ctx} />}
            {step === 'review' && <ReviewStep ctx={ctx} />}
          </div>
        </main>
        <StudioAside ctx={ctx} />
      </div>
    </div>
  )
}

/** Job context and Career Brain references beside the current step. */
function StudioAside({ ctx }: { ctx: StudioCtx }) {
  const { t, lang } = useI18n()
  const { agent, facts, propose, proposals, confirmProposal, dismissProposal } = useCareer()
  const { job, jd, setJd, updateJob, track } = ctx
  const [statement, setStatement] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const context = `${job.company} — ${job.role}`
  const mine = proposals.filter((p) => p.context === context && !p.unitRef)

  const check = async () => {
    setBusy(true)
    setNote('')
    try {
      const r = await agent.detectFact({ language: lang, statement, facts: facts.map(factLine) })
      // Never canonical until confirmed.
      if (r.isNewFact) propose({ text: r.fact.text, category: r.fact.category, subject: r.fact.subject, context, unitRef: null, trackHint: track?.id ?? '' })
      else setNote(t('st.factMatched'))
      setStatement('')
    } catch (e) {
      setNote(errorText(e, t))
    } finally {
      setBusy(false)
    }
  }

  const box = 'rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.04)]'
  return (
    <aside className="flex min-w-0 flex-col gap-4">
      <div className={box}>
        <p className="text-[12px] font-medium tracking-wide text-ink-3 uppercase">{t('st.jdPanel')}</p>
        <textarea
          rows={10}
          value={jd}
          onChange={(e) => setJd(e.target.value)}
          placeholder={t('st.jdPh')}
          className="mt-2 block w-full resize-y rounded-xl bg-[#f5f5f7] px-3 py-2 text-[12.5px] leading-relaxed text-ink placeholder:text-ink-3/70 focus:bg-white focus:outline-none"
        />
      </div>

      <div className={box}>
        <p className="text-[12px] font-medium tracking-wide text-ink-3 uppercase">{t('st.tellAi')}</p>
        <textarea
          rows={2}
          value={statement}
          onChange={(e) => setStatement(e.target.value)}
          placeholder={t('st.tellAiPh')}
          className="mt-2 block w-full resize-none rounded-xl bg-[#f5f5f7] px-3 py-2 text-[13px] text-ink placeholder:text-ink-3/70 focus:bg-white focus:outline-none"
        />
        <Button className="mt-2 h-8 px-3" loading={busy} disabled={!statement.trim()} onClick={() => void check()}>
          {t('st.check')}
        </Button>
        {note && <p className="mt-2 text-[12px] text-ink-3">{note}</p>}
        {mine.map((p) => (
          <div key={p.id} className="mt-3 rounded-xl bg-[#f5f5f7] px-3 py-2.5">
            <p className="text-[12px] font-medium text-ink">{t('re.newFactDetected')}</p>
            <p className="mt-0.5 text-[13px] text-ink-2">“{p.text}”</p>
            <p className="mt-0.5 text-[12px] text-ink-3">{t('re.addToBrain')}</p>
            <ProposalActions text={p.text} onConfirm={(text) => confirmProposal(p.id, text === p.text ? undefined : { text })} onDismiss={() => dismissProposal(p.id)} />
          </div>
        ))}
      </div>

      <div className={box}>
        <p className="text-[12px] font-medium tracking-wide text-ink-3 uppercase">{t('st.notes')}</p>
        <textarea
          rows={4}
          value={job.notes}
          onChange={(e) => updateJob({ notes: e.target.value })}
          placeholder={t('st.notesPh')}
          className="mt-2 block w-full resize-y rounded-xl bg-[#f5f5f7] px-3 py-2 text-[13px] text-ink placeholder:text-ink-3/70 focus:bg-white focus:outline-none"
        />
        <p className="mt-1.5 text-[11.5px] text-ink-3">{t('st.notesHint')}</p>
      </div>
    </aside>
  )
}

/** The approval ("this job is OK") that tailors the résumé(s) to the JD, and its progress. */
function AutoTailorBar({ ctx }: { ctx: StudioCtx }) {
  const { t } = useI18n()
  const { studio, setStudio, langs, perLang, autoTailor: a, jd, goto } = ctx
  const name = (l: ResumeLang) => t(`d.lang.${l}` as MessageKey)
  const box = 'mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-white px-4 py-3 text-[13px] shadow-[0_0_0_1px_rgba(0,0,0,0.04)]'
  if (!langs.length) return null
  const untailored = langs.filter((l) => !perLang[l].tailored)

  if (a.running) return <p className={box}><Spinner className="text-ink-3" /><span className="text-ink">{t('at.running', { lang: name(a.running) })}</span></p>
  if (a.error) return <p className={`${box} text-[#a2524b]`}>{t('at.error', { error: a.error })}</p>
  if (studio.autoTailor) {
    if (!jd.trim()) return <p className={`${box} text-ink-2`}>{t('at.needJd')}</p>
    const missing = untailored.filter((l) => !perLang[l].base)
    if (missing.length) return <p className={`${box} text-[#a2524b]`}>{t('at.missing', { lang: missing.map(name).join(' / ') })}</p>
  }
  if (a.done.length || (studio.autoTailoredAt && !untailored.length))
    return (
      <div className={box}>
        <Icon name="check" className="size-4 text-ink-2" />
        <span className="min-w-0 flex-1 text-ink">{t('at.done', { langs: (a.done.length ? a.done : langs).map(name).join(' / ') })}</span>
        <button type="button" onClick={() => goto('resume')} className="font-medium text-[#0071e3]">
          {t('at.check')}
        </button>
      </div>
    )
  if (!untailored.length || studio.autoTailor) return null
  return (
    <div className={box}>
      <span className="min-w-0 flex-1 text-ink-3">{t('at.approveHint')}</span>
      <Button variant="primary" icon="sparkles" onClick={() => setStudio((s) => ({ ...s, autoTailor: true }))}>
        {t('at.approve')}
      </Button>
    </div>
  )
}
