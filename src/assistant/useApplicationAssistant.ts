import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useCareer } from '../career/context'
import { usePersistentState } from '../hooks/usePersistentState'
import { useExtensionBridge, type ActionResult } from '../hooks/useExtensionBridge'
import { useI18n } from '../i18n/context'
import { useInterviews } from '../interview/context'
import { useRecording } from '../recording/context'
import type { InterviewRecording } from '../shared/media/recording'
import type { AnswerKey } from '../lib/answers'
import {
  buildAutofillProfile,
  buildProfileContent,
  parseApplicationProfile,
  parseInbox,
  parseSyncMeta,
  type ApplicationProfile,
  type InboxItem,
} from '../lib/applicationProfile'
import { hostname, todayISO } from '../lib/format'
import type { Opportunity } from '../lib/opportunities'
import type { ApplicationMaterial } from '../lib/studio'
import { emptyStudio } from '../lib/studio'
import { APP_PROFILE_KEY, EXT_INBOX_KEY, EXT_SYNC_KEY } from '../lib/storage'
import { profileHash, type PendingAction, type RecordingTransfer } from '../shared/autofill'
import type { Job, JobInput } from '../types/job'

export type SyncStatus = 'not_synced' | 'synced' | 'outdated'
export interface AssistantNotice {
  id: string
  text: string
}

interface Deps {
  jobs: Job[]
  opportunities: Opportunity[]
  addJob: (input: JobInput) => string
  updateJobWith: (id: string, fn: (job: Job) => Partial<JobInput>) => void
}

/** App-side state of the Application Assistant: Application Profile, sync status, inbox, queued actions. */
export function useApplicationAssistant({ jobs, opportunities, addJob, updateJobWith }: Deps) {
  const { t, lang } = useI18n()
  const { facts, answers, setAnswers, library } = useCareer()
  const { stories, interviews, createInterview } = useInterviews()
  const recording = useRecording()
  const { recordings, importExternal } = recording
  const [appProfile, setAppProfile] = usePersistentState(APP_PROFILE_KEY, parseApplicationProfile)
  const [meta, setMeta] = usePersistentState(EXT_SYNC_KEY, parseSyncMeta)
  const [inbox, setInbox] = usePersistentState(EXT_INBOX_KEY, parseInbox)
  const [notices, setNotices] = useState<AssistantNotice[]>([])

  const content = useMemo(() => buildProfileContent({ appProfile, answers, facts, library, jobs, opportunities, stories, lang, interviews, recordings }), [appProfile, answers, facts, library, jobs, opportunities, stories, lang, interviews, recordings])
  const version = useMemo(() => profileHash(content), [content])
  const status: SyncStatus = !meta.syncedAt ? 'not_synced' : meta.syncedVersion === version ? 'synced' : 'outdated'

  // Set below, once the bridge exists; called only from bridge messages (after render).
  const fetchRef = useRef<(actionId: string, r: RecordingTransfer) => void>(() => {})

  const notify = useCallback((text: string) => setNotices((n) => [...n, { id: crypto.randomUUID(), text }].slice(-3)), [])

  /** Apply what the extension queued. Status changes only because the user asked for them there. */
  const onActions = useCallback(
    (actions: PendingAction[]): ActionResult[] => {
      const done = new Set(meta.processedIds)
      const createdHere = new Set<string>()
      const results = actions.map((a): ActionResult => {
        if (done.has(a.id)) return { handled: true }
        if (a.kind === 'mark_applied') {
          const job = jobs.find((j) => j.id === a.applicationId)
          if (!job) return { handled: true }
          if (job.status === 'wishlist' || job.status === 'preparing') {
            updateJobWith(job.id, (j) => ({ status: 'applied', appliedDate: j.appliedDate || todayISO(), studio: { ...(j.studio ?? emptyStudio()), appliedAt: Date.now() } }))
            notify(t('aa.notice.applied', { name: `${job.company} — ${job.role}` }))
          }
          return { handled: true }
        }
        if (a.kind === 'create_application') {
          const d = a.draft
          const id = addJob({ company: d.company, role: d.role, location: d.location, salary: '', link: d.link, status: 'preparing', appliedDate: '', notes: '', jd: d.jd, source: hostname(d.link), analysis: null, market: d.market })
          notify(t('aa.notice.created', { name: `${d.company} — ${d.role}` }))
          return { handled: true, applicationId: id }
        }
        if (a.kind === 'save_material') {
          if (!jobs.some((j) => j.id === a.applicationId)) return { handled: true }
          const now = Date.now()
          // Job-specific: stored with this application, never in the universal Answer Library.
          const m: ApplicationMaterial = { id: crypto.randomUUID(), type: 'screening_answer', language: a.language, content: a.content, status: 'confirmed', rationale: '', question: a.question, engine: a.engine === 'ai' ? 'ai' : 'manual', editCount: 0, createdAt: now, updatedAt: now }
          updateJobWith(a.applicationId, (j) => ({ studio: { ...(j.studio ?? emptyStudio()), materials: [...(j.studio?.materials ?? []), m] } }))
          notify(t('aa.notice.material'))
          return { handled: true }
        }
        if (a.kind === 'create_interview') {
          const d = a.draft
          if (interviews.some((i) => i.id === d.id) || createdHere.has(d.id)) return { handled: true }
          const job = jobs.find((j) => j.id === d.applicationId)
          createdHere.add(d.id)
          // The same Interview model as everywhere else; no calendar event unless the user adds one in the app.
          void createInterview(
            { applicationId: job?.id ?? '', opportunityId: job?.opportunityId ?? '', company: d.company, role: d.role, market: job?.market ?? 'cn', round: d.round, interviewType: 'other', language: lang, date: d.date, time: '', durationMinutes: 60, interviewerName: '', interviewerRole: '', meetingUrl: d.meetingUrl, status: 'scheduled', resumeId: job?.studio?.tailoredResumeId || job?.studio?.baseResumeId || '', notes: '' },
            false,
            undefined,
            d.id,
          )
          notify(t('aa.notice.interview', { name: `${d.company} — ${d.round || d.role}` }))
          return { handled: true }
        }
        if (a.kind === 'attach_recording') {
          const r = a.recording
          if (recordings.some((x) => x.id === r.id)) return { handled: true }
          // Never attach to the wrong place: the interview must exist here. Otherwise it stays in the extension.
          if (r.interviewId && !interviews.some((i) => i.id === r.interviewId) && !createdHere.has(r.interviewId)) return { handled: false }
          fetchRef.current(a.id, r)
          return { handled: false }
        }
        // Factual corrections wait in the inbox for confirmation here.
        setInbox((prev) => (prev.some((x) => x.kind === a.kind && x.label === a.label && x.to === a.to) ? prev : [...prev, a]))
        notify(t('aa.notice.inbox'))
        return { handled: true }
      })
      // Only what was actually applied; a recording still waiting for its media is not "processed".
      setMeta((m) => ({ ...m, processedIds: [...m.processedIds, ...actions.filter((_, i) => results[i].handled).map((a) => a.id)].slice(-300) }))
      return results
    },
    [meta.processedIds, jobs, addJob, updateJobWith, setInbox, setMeta, notify, t, interviews, createInterview, lang, recordings],
  )

  const onSynced = useCallback((v: string, at: number) => setMeta((m) => ({ ...m, syncedVersion: v, syncedAt: at })), [setMeta])
  const { extension, sync, requestMedia, ack } = useExtensionBridge(onActions, onSynced)

  // A recording from the extension: fetch its media over the bridge, store it here (IndexedDB),
  // and only then acknowledge, so the extension deletes its copy only once this one is safe.
  const inFlight = useRef(new Set<string>())
  const fetchRecording = (actionId: string, r: RecordingTransfer) => {
    if (inFlight.current.has(r.id)) return
    inFlight.current.add(r.id)
    void requestMedia(r.id)
      .then(async (blob) => {
        const now = Date.now()
        const meta: InterviewRecording = { ...r, questionId: '', status: 'stopped', fileName: '', fileSize: blob.size, localAssetRef: r.id, transcriptionStatus: 'none', transcriptId: '', provider: '', error: '', origin: 'extension', deleteAfter: 0, createdAt: now, updatedAt: now }
        await importExternal(meta, blob)
        ack([actionId])
        setMeta((m) => ({ ...m, processedIds: [...m.processedIds, actionId].slice(-300) }))
        notify(t('aa.notice.recording'))
      })
      .catch(() => {})
      .finally(() => inFlight.current.delete(r.id))
  }
  useEffect(() => {
    fetchRef.current = fetchRecording
  })

  const syncNow = useCallback(() => sync(buildAutofillProfile(content)), [sync, content])

  const saveProfile = useCallback((p: ApplicationProfile) => setAppProfile({ ...p, confirmedAt: Date.now() }), [setAppProfile])

  /** Apply a confirmed correction. Profile fields use dotted paths, e.g. "personal.phoneNumber", "education.0.end". */
  const applyInbox = useCallback(
    (item: InboxItem) => {
      if (item.kind === 'profile_update') {
        setAppProfile((p) => {
          const next = structuredClone(p) as unknown as Record<string, unknown>
          const path = item.field.split('.')
          let cur: Record<string, unknown> = next
          for (const k of path.slice(0, -1)) cur = (cur[k] ?? {}) as Record<string, unknown>
          if (typeof cur[path.at(-1)!] === 'string') cur[path.at(-1)!] = item.to
          return { ...(next as unknown as ApplicationProfile), confirmedAt: Date.now() }
        })
      } else {
        setAnswers((lib) => ({ ...lib, [item.key]: { ...lib[item.key as AnswerKey], [item.market]: item.to } }))
      }
      setInbox((prev) => prev.filter((x) => x.id !== item.id))
    },
    [setAppProfile, setAnswers, setInbox],
  )
  const dismissInbox = useCallback((id: string) => setInbox((prev) => prev.filter((x) => x.id !== id)), [setInbox])
  const dismissNotice = useCallback((id: string) => setNotices((n) => n.filter((x) => x.id !== id)), [])

  return { appProfile, saveProfile, content, status, meta, extension, syncNow, inbox, applyInbox, dismissInbox, notices, dismissNotice }
}
