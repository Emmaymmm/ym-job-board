import { useState } from 'react'
import { useCareer } from '../career/context'
import { MaterialsStep } from '../components/studio/MaterialsStep'
import { OverviewStep } from '../components/studio/OverviewStep'
import { FitSection, RoleBreakdown } from '../components/studio/FitSection'
import { ProcessBar } from '../components/studio/ProcessBar'
import { ResumeSection } from '../components/studio/ResumeSection'
import { useJdAnalysis } from '../components/studio/useJdAnalysis'
import { OneTapRunner } from '../components/studio/OneTap'
import type { LangResumes, StudioCtx, StudioStep } from '../components/studio/types'
import { useAutoTailor, useTailor } from '../components/studio/useTailor'
import { kindLabel } from '../components/discover/labels'
import { ProposalActions } from '../components/resume/ResumeEditor'
import { AiModeBadge } from '../components/ui/AiModeBadge'
import { useAssistant } from '../assistant/context'
import { Button } from '../components/ui/Button'
import { Icon } from '../components/ui/Icon'
import { errorText, useI18n } from '../i18n/context'
import type { MessageKey } from '../i18n/en'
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
  // Materials start folded (rarely needed); they open when there is something in them.
  const [materialsOpen, setMaterialsOpen] = useState(() => (job.studio?.materials.length ?? 0) > 0)
  const goto = (step: StudioStep) => {
    if (step === 'materials') setMaterialsOpen(true)
    // After render, so a section that just opened can be scrolled to.
    requestAnimationFrame(() => document.getElementById(`studio-${step}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }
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
    goto,
    onOpenLibrary,
  }
  const { tailorLang, errorOf } = useTailor(base0)
  const jdRun = useJdAnalysis(base0)
  const autoTailor = useAutoTailor(base0, tailorLang, errorOf)
  const ctx: StudioCtx = { ...base0, tailorLang, autoTailor }

  const stage = STAGE_META[job.status]
  const langNote = manual ? (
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
  )

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-24 sm:px-8">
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
      {linkedDeleted && <p className="mt-3 text-[12.5px] text-ink-3">{t('st.linkedDeleted')}</p>}

      <OneTapRunner ctx={ctx} />
      <div className="mt-5 flex flex-col gap-8">
        <ProcessBar ctx={ctx} />

        <Section id="overview" title={t('sf.overview')}>
          <FitSection ctx={ctx} run={jdRun} />
        </Section>

        <Section id="jd" title={t('sf.about')}>
          <RoleBreakdown ctx={ctx} />
        </Section>

        <Section id="resume" title={t('st.tab.resume')}>
          <ResumeSection ctx={ctx} langNote={langNote} />
        </Section>

        <Fold id="materials" title={t('sf.materials')} hint={t('sf.materialsHint')} open={materialsOpen} onToggle={setMaterialsOpen}>
          <MaterialsStep ctx={ctx} />
        </Fold>

        <Fold id="more" title={t('sf.moreTitle')} hint={t('sf.moreHint')}>
          <div className="flex flex-col gap-6">
            <OverviewStep ctx={ctx} />
            <StudioAside ctx={ctx} />
          </div>
        </Fold>
      </div>
    </div>
  )
}

function Section({ id, title, children }: { id: StudioStep; title: string; children: React.ReactNode }) {
  return (
    <section id={`studio-${id}`} className="scroll-mt-4">
      <h3 className="mb-2.5 px-1 text-[19px] font-semibold tracking-[-0.01em] text-ink">{title}</h3>
      {children}
    </section>
  )
}

/** A quieter section that starts folded: things that are only needed sometimes. */
function Fold({ id, title, hint, open, onToggle, children }: { id: string; title: string; hint: string; open?: boolean; onToggle?: (open: boolean) => void; children: React.ReactNode }) {
  const [own, setOwn] = useState(false)
  const isOpen = open ?? own
  const toggle = () => (onToggle ? onToggle(!isOpen) : setOwn(!isOpen))
  return (
    <section id={`studio-${id}`} className="scroll-mt-4">
      <button type="button" onClick={toggle} aria-expanded={isOpen} className="flex w-full items-center gap-3 rounded-2xl bg-black/[0.03] px-4 py-3 text-left hover:bg-black/[0.05]">
        <span className="min-w-0 flex-1">
          <span className="block text-[14.5px] font-semibold text-ink">{title}</span>
          <span className="block text-[12px] leading-relaxed text-ink-3">{hint}</span>
        </span>
        <Icon name="chevronRight" className={`size-4 shrink-0 text-ink-3 transition-transform ${isOpen ? 'rotate-90' : ''}`} />
      </button>
      {isOpen && <div className="mt-4">{children}</div>}
    </section>
  )
}

/** Job context and Career Brain references beside the current step. */
function StudioAside({ ctx }: { ctx: StudioCtx }) {
  const { t, lang } = useI18n()
  const { agent, facts, propose, proposals, confirmProposal, dismissProposal } = useCareer()
  const { job, updateJob, track } = ctx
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
