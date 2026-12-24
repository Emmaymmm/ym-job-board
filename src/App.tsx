import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Board } from './components/Board'
import { DataSheet } from './components/DataSheet'
import { EventSheet } from './components/EventSheet'
import { UpcomingEvents } from './components/UpcomingEvents'
import { useCalendar } from './calendar/context'
import { isUpcoming, sortEvents } from './lib/events'
import { CalendarPage, type CalendarFocus } from './pages/CalendarPage'
import { Header, type Page } from './components/Header'
import { JobModal } from './components/JobModal'
import { ResumesSummary } from './components/ResumesSummary'
import { Summary } from './components/Summary'
import { ApplyQueue } from './components/ApplyQueue'
import { EmptyDevice } from './components/EmptyDevice'
import { useApplyBridge } from './lib/applyBridge'
import { useClaudeResults } from './lib/useClaudeResults'
import { useClaudeJobInfo } from './lib/useClaudeJobInfo'
import { useMailUpdates } from './lib/useMailUpdates'
import { MailUpdates } from './components/MailUpdates'
import { CountryFilter } from './components/CountryFilter'
import { countryOf, matchesCountry, parseCountryFilter } from './lib/countries'
import { useJobs } from './hooks/useJobs'
import { useI18n } from './i18n/context'
import { useMarket } from './market/context'
import { usePersistentState } from './hooks/usePersistentState'
import { parseOpportunities } from './lib/opportunities'
import { isProfileEmpty, parseProfile, profileToMarkdown } from './lib/profile'
import { BOARD_COUNTRY_KEY, LEADS_KEY, OPPORTUNITIES_KEY, PROFILE_KEY, readKey, SCHEMA_VERSION, SCHEMA_VERSION_KEY, writeKey } from './lib/storage'
import { DiscoverPage } from './pages/DiscoverPage'
import { ProfilePage, type CareerTab } from './pages/ProfilePage'
import { StudioPage } from './pages/StudioPage'
import { ForgePage } from './pages/ForgePage'
import { canGoBackFromForge, openForge } from './lib/forge'
import { GoalsPage } from './pages/GoalsPage'
import { GoalSheet } from './components/goals/GoalSheet'
import { GoalsSummary } from './components/goals/GoalsSummary'
import { useGoals } from './goals/useGoals'
import { useJobDates } from './hooks/useJobDates'
import { useCareer } from './career/context'
import type { ProgressInputs } from './lib/goals'
import { useInterviews } from './interview/context'
import { completedSessions } from './lib/practice'
import { isPrepared } from './lib/stories'
import { InterviewsPage } from './pages/InterviewsPage'
import { InterviewPage } from './pages/InterviewPage'
import { InterviewSheet } from './components/interview/InterviewSheet'
import { InterviewsSummary } from './components/interview/InterviewsSummary'
import { AssistantContext } from './assistant/context'
import { useApplicationAssistant } from './assistant/useApplicationAssistant'
import { ApplicationAssistantSheet } from './components/assistant/ApplicationAssistantSheet'
import { AssistantNotices } from './components/assistant/AssistantNotices'
import { ResumePreview } from './components/resume/ResumePreview'
import type { Job, StageId } from './types/job'

type ModalState = { mode: 'create'; status: StageId } | { mode: 'edit'; job: Job } | { mode: 'data'; focus?: 'cloud' } | null

const PAGES: readonly Page[] = ['board', 'discover', 'calendar', 'profile', 'goals', 'interviews']
/** "#discover" → discover; "#studio/<applicationId>" → studio; "#interview/<id>?s=practice" → an Interview Workspace. */
const routeFromHash = (): { page: Page; studioId: string; interviewId: string } => {
  const h = location.hash.slice(1).split('?')[0]
  // "#forge/<resumeId>?job=<applicationId>" opens the A4 résumé editor; the id rides in studioId.
  if (h.startsWith('forge/') && h.length > 6) return { page: 'forge', studioId: decodeURIComponent(h.slice(6)), interviewId: '' }
  // "#resume/<id>" (from the Application Assistant) shows a résumé over the dashboard.
  if (h.startsWith('resume/')) return { page: 'board', studioId: '', interviewId: '' }
  if (h.startsWith('studio/') && h.length > 7) return { page: 'studio', studioId: decodeURIComponent(h.slice(7)), interviewId: '' }
  if (h.startsWith('interview/') && h.length > 10) return { page: 'interview', studioId: '', interviewId: decodeURIComponent(h.slice(10)) }
  return { page: (PAGES as readonly string[]).includes(h) ? (h as Page) : 'board', studioId: '', interviewId: '' }
}

/** Stored opportunities, or the pre-Sprint-2 Discover leads migrated (the old key is left untouched). */
const loadOpportunities = (raw: unknown) => parseOpportunities(raw, readKey(LEADS_KEY))

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))

export default function App() {
  const { jobs, addJob, addJobs, updateJob, updateJobWith, deleteJob, moveJob } = useJobs()
  const { t } = useI18n()
  const { market } = useMarket()
  const { events, editor, closeEditor } = useCalendar()
  const { library } = useCareer()
  const goalsApi = useGoals(market)
  const syncJobDates = useJobDates()
  /** null = closed; '' = new goal; otherwise the goal id. */
  const [goalSheet, setGoalSheet] = useState<string | null>(null)
  const [calendarFocus, setCalendarFocus] = useState<CalendarFocus | null>(null)
  // The board shows every country; a filter narrows it to one country, or to China / outside China.
  const [countryFilter, setCountryFilter] = usePersistentState(BOARD_COUNTRY_KEY, parseCountryFilter)
  const marketJobs = useMemo(() => jobs.filter((j) => matchesCountry(j, countryFilter)), [jobs, countryFilter])
  const [profile, setProfile] = usePersistentState(PROFILE_KEY, parseProfile)
  // Sprint 2: opportunities replace the old Discover "leads"; those are migrated on first read and the old key is kept.
  const [opportunities, setOpportunities] = usePersistentState(OPPORTUNITIES_KEY, loadOpportunities)
  const [page, setPageState] = useState<Page>(() => routeFromHash().page)
  const [studioId, setStudioId] = useState(() => routeFromHash().studioId)
  const [interviewId, setInterviewId] = useState(() => routeFromHash().interviewId)
  const resumeFromHash = () => (location.hash.startsWith('#resume/') ? decodeURIComponent(location.hash.slice(8)) : '')
  const [previewResumeId, setPreviewResumeId] = useState(resumeFromHash)
  const [assistantSheet, setAssistantSheet] = useState(false)
  const interviewsApi = useInterviews()
  const [careerTab, setCareerTab] = useState<CareerTab>('profile')
  const [modal, setModal] = useState<ModalState>(null)
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const searchRef = useRef<HTMLInputElement>(null)

  const profileMarkdown = useMemo(() => profileToMarkdown(profile), [profile])
  const profileEmpty = isProfileEmpty(profile)
  const inboxCount = opportunities.filter((o) => o.state === 'new' && !o.applicationId).length

  useEffect(() => {
    if (readKey(SCHEMA_VERSION_KEY) !== SCHEMA_VERSION) writeKey(SCHEMA_VERSION_KEY, SCHEMA_VERSION)
  }, [])

  const setPage = useCallback((p: Page) => {
    history.replaceState(null, '', p === 'board' ? location.pathname : `#${p}`)
    setPageState(p)
    window.scrollTo({ top: 0 })
  }, [])

  useEffect(() => {
    const onHash = () => {
      const r = routeFromHash()
      setPageState(r.page)
      setStudioId(r.studioId)
      setInterviewId(r.interviewId)
      setPreviewResumeId(resumeFromHash())
      // Opening an Interview Workspace from an application sheet replaces the sheet.
      if (r.page === 'interview' || r.page === 'interviews' || r.page === 'forge') {
        setModal(null)
        window.scrollTo({ top: 0 })
      }
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // Interview goals count only real records: finished practice sessions, written reviews, confirmed story answers.
  useApplyBridge({ jobs, library, updateJobWith })
  useClaudeResults(jobs, updateJobWith)
  useClaudeJobInfo(jobs, updateJobWith, opportunities, setOpportunities)
  const mail = useMailUpdates(jobs, addJob, updateJobWith, deleteJob)
  const assistant = useApplicationAssistant({ jobs, opportunities, addJob, updateJobWith })
  const { practice, reviews, stories } = interviewsApi
  const interviewProgress = useMemo(
    () => ({
      sessionsEnded: completedSessions(practice).map((s) => s.endedAt),
      reviewsAt: reviews.filter((r) => r.engine !== 'manual' || r.userNotes.trim()).map((r) => r.createdAt),
      storiesPreparedAt: stories.filter(isPrepared).map((s) => Math.max(...s.versions.filter((v) => v.state === 'confirmed' || v.state === 'locked').map((v) => v.updatedAt))),
    }),
    [practice, reviews, stories],
  )
  const progressInputs = useMemo<ProgressInputs>(() => ({ jobs, opportunities, library, interview: interviewProgress }), [jobs, opportunities, library, interviewProgress])
  // Automatic goals complete when the real data reaches their target (never from opened links).
  const doneGoalIds = useMemo(() => new Set(goalsApi.goals.filter((g) => g.status === 'completed' || g.status === 'archived').map((g) => g.id)), [goalsApi.goals])
  const { reconcile } = goalsApi
  useEffect(() => reconcile(progressInputs), [progressInputs, reconcile])

  const visibleJobs = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase()
    if (!q) return marketJobs
    return marketJobs.filter((j) => [j.company, j.role, j.location, countryOf(j), j.notes, j.source].some((f) => f.toLowerCase().includes(q)))
  }, [marketJobs, deferredQuery])

  const openCreate = useCallback((status: StageId = 'wishlist') => setModal({ mode: 'create', status }), [])
  /** Application Studio for one application (also reachable from Discover). */
  const openStudio = useCallback((jobId: string) => {
    history.replaceState(null, '', `#studio/${encodeURIComponent(jobId)}`)
    setModal(null)
    setStudioId(jobId)
    setPageState('studio')
    window.scrollTo({ top: 0 })
  }, [])
  // Preparing applications open straight into the Studio; others open their sheet, which links to it.
  const openEdit = useCallback((job: Job) => (job.status === 'preparing' ? openStudio(job.id) : setModal({ mode: 'edit', job })), [openStudio])
  const closeModal = useCallback(() => setModal(null), [])
  /** From an application's sheet: open the calendar on its next event, showing only its events. */
  const viewInCalendar = useCallback(
    (jobId: string) => {
      const job = jobs.find((j) => j.id === jobId)
      const mine = sortEvents(events.filter((e) => e.jobId === jobId))
      const next = mine.find((e) => isUpcoming(e)) ?? mine.at(-1)
      setCalendarFocus({ jobId, label: job ? `${job.company} — ${job.role}` : '', date: next?.date ?? '' })
      setModal(null)
      setPage('calendar')
    },
    [jobs, events, setPage],
  )

  const openProfile = useCallback(() => {
    setModal(null)
    setPage('profile')
  }, [setPage])

  // Keyboard shortcuts: N for a new application, / to search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (modal || isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault()
        openCreate()
      } else if (e.key === '/' && page === 'board') {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [modal, page, openCreate])

  const previewResume = previewResumeId ? library.resumes.find((r) => r.id === previewResumeId) : undefined

  return (
    <AssistantContext.Provider value={assistant}>
    <div className="flex min-h-dvh flex-col">
      <Header
        ref={searchRef}
        page={page}
        onPageChange={(p) => {
          setCalendarFocus(null)
          if (p !== 'forge') return setPage(p)
          // Résumé tab: the A4 editor on the résumé edited most recently, or the library when there is none.
          const latest = [...library.resumes].filter((r) => !r.archived).sort((a, b) => Math.max(b.updatedAt, b.forgeUpdatedAt ?? 0) - Math.max(a.updatedAt, a.forgeUpdatedAt ?? 0))[0]
          if (latest) openForge(latest.id)
          else {
            setCareerTab('resumes')
            setPage('profile')
          }
        }}
        inboxCount={inboxCount}
        query={query}
        onQueryChange={setQuery}
        onAdd={() => openCreate()}
        onOpenData={() => setModal({ mode: 'data' })}
      />

      <main className="flex flex-1 flex-col">
        {page === 'board' && (
          <>
            <EmptyDevice empty={!jobs.length && !opportunities.length && !library.resumes.length} onOpenCloud={() => setModal({ mode: 'data', focus: 'cloud' })} />
            <ApplyQueue jobs={jobs} onOpen={openStudio} />
            <MailUpdates jobs={jobs} pending={mail.pending} recent={mail.recent} onOpen={openEdit} onLink={mail.link} onAdd={mail.add} onIgnore={mail.ignore} onUndo={mail.undo} />
            <Summary jobs={marketJobs} filter={countryFilter} />
            <ResumesSummary
              onViewAll={() => {
                setCareerTab('resumes')
                setPage('profile')
              }}
            />
            <GoalsSummary goals={goalsApi.goals} inputs={progressInputs} onOpen={setGoalSheet} onAdd={() => setGoalSheet('')} onViewAll={() => setPage('goals')} />
            <UpcomingEvents onOpenCalendar={() => setPage('calendar')} doneGoalIds={doneGoalIds} />
            <InterviewsSummary onViewAll={() => setPage('interviews')} />
            {deferredQuery && (
              <p className="-mt-3 px-4 pb-4 text-[13px] text-ink-3 sm:px-8">
                {t(visibleJobs.length === 1 ? 'board.result' : 'board.results', { n: visibleJobs.length, q: deferredQuery.trim() })}
              </p>
            )}
            <CountryFilter jobs={jobs} value={countryFilter} onChange={setCountryFilter} />
            <Board jobs={visibleJobs} onAdd={openCreate} onOpen={openEdit} onMove={moveJob} />
          </>
        )}
        {page === 'discover' && (
          <DiscoverPage
            profileMarkdown={profileMarkdown}
            profileEmpty={profileEmpty}
            jobs={jobs}
            opportunities={opportunities}
            setOpportunities={setOpportunities}
            addApplication={addJob}
            onOpenProfile={openProfile}
            onOpenSettings={() => setModal({ mode: 'data' })}
            onOpenTracker={() => setPage('board')}
            onOpenStudio={openStudio}
            updateJobWith={updateJobWith}
          />
        )}
        {page === 'interviews' && <InterviewsPage onBack={() => setPage('board')} />}
        {page === 'interview' && (
          <InterviewPage
            key={interviewId}
            interviewId={interviewId}
            jobs={jobs}
            opportunities={opportunities}
            onBack={() => setPage('interviews')}
            onOpenApplication={(id) => {
              const job = jobs.find((j) => j.id === id)
              if (job) openEdit(job)
            }}
          />
        )}
        {page === 'goals' && <GoalsPage goals={goalsApi.goals} inputs={progressInputs} onOpen={setGoalSheet} onAdd={() => setGoalSheet('')} onBack={() => setPage('board')} />}
        {page === 'calendar' && (
          <CalendarPage key={calendarFocus ? `${calendarFocus.jobId}|${calendarFocus.date}` : 'all'} focus={calendarFocus} onClearFocus={() => setCalendarFocus(null)} />
        )}
        {page === 'profile' && <ProfilePage profile={profile} onChange={setProfile} tab={careerTab} onTabChange={setCareerTab} profileMarkdown={profileMarkdown} />}
        {page === 'forge' && (
          <ForgePage
            key={studioId}
            resumeId={studioId}
            jobs={jobs}
            jobId={new URLSearchParams(location.hash.split('?')[1] ?? '').get('job') ?? ''}
            onBack={() => {
              if (canGoBackFromForge()) return history.back()
              setCareerTab('resumes')
              setPage('profile')
            }}
          />
        )}
        {page === 'studio' && (
          <StudioPage
            key={studioId}
            jobId={studioId}
            jobs={jobs}
            updateJobWith={updateJobWith}
            opportunities={opportunities}
            setOpportunities={setOpportunities}
            profile={profile}
            onBack={() => setPage('board')}
            onOpenAssistant={() => setAssistantSheet(true)}
            onOpenLibrary={() => {
              setCareerTab('resumes')
              setPage('profile')
            }}
          />
        )}
      </main>

      {modal?.mode === 'create' && (
        <JobModal
          defaultStatus={modal.status}
          market={market}
          profile={profileMarkdown}
          profileEmpty={profileEmpty}
          onOpenProfile={openProfile}
          onClose={closeModal}
          onSave={(input, calendar) => {
            const id = addJob(input)
            void syncJobDates({ ...input, id, createdAt: Date.now(), updatedAt: Date.now() }, { ...input, calendar }).then((dateEvents) => updateJob(id, { dateEvents }))
            closeModal()
          }}
        />
      )}
      {modal?.mode === 'edit' && (
        <JobModal
          key={modal.job.id}
          job={modal.job}
          profile={profileMarkdown}
          profileEmpty={profileEmpty}
          onOpenProfile={openProfile}
          onClose={closeModal}
          onSave={(input, calendar) => {
            const job = { ...modal.job, ...input }
            updateJob(modal.job.id, input)
            void syncJobDates(job, { ...input, calendar }).then((dateEvents) => updateJob(job.id, { dateEvents }))
            closeModal()
          }}
          onAnalysis={(analysis, jd) => updateJob(modal.job.id, { analysis, jd })}
          onViewInCalendar={viewInCalendar}
          onOpenStudio={() => openStudio(modal.job.id)}
          linkedJd={opportunities.find((o) => o.id === modal.job.opportunityId)?.jd ?? ''}
          onDelete={() => {
            deleteJob(modal.job.id)
            closeModal()
          }}
        />
      )}
      {modal?.mode === 'data' && <DataSheet jobs={jobs} onImport={addJobs} onClose={closeModal} focus={modal.focus} onOpenAssistant={() => setAssistantSheet(true)} />}
      {assistantSheet && <ApplicationAssistantSheet onClose={() => setAssistantSheet(false)} />}
      {previewResume && (
        <ResumePreview
          resume={previewResume}
          onClose={() => {
            history.replaceState(null, '', location.pathname)
            setPreviewResumeId('')
          }}
        />
      )}
      <AssistantNotices />
      {/* Last, so it opens above an application's sheet. */}
      {/* A goal's milestone opens the goal, not the event editor. */}
      {editor && !('event' in editor && editor.event.goalId) && <EventSheet key={'event' in editor ? editor.event.id : 'new'} jobs={jobs} />}
      {interviewsApi.createTarget && <InterviewSheet jobs={jobs} onClose={interviewsApi.closeCreate} />}
      {(goalSheet !== null || (editor && 'event' in editor && editor.event.goalId)) && (
        <GoalSheet
          key={goalSheet ?? (editor && 'event' in editor ? editor.event.goalId : '')}
          goalId={goalSheet || (editor && 'event' in editor ? editor.event.goalId : '') || null}
          api={goalsApi}
          inputs={progressInputs}
          onClose={() => {
            setGoalSheet(null)
            closeEditor()
          }}
          onViewInCalendar={(date) => {
            setGoalSheet(null)
            closeEditor()
            setCalendarFocus({ jobId: '', label: '', date })
            setPage('calendar')
          }}
          onOpenCareerFacts={() => {
            setGoalSheet(null)
            closeEditor()
            setCareerTab('facts')
            setPage('profile')
          }}
        />
      )}
    </div>
    </AssistantContext.Provider>
  )
}
