import { useCallback } from 'react'
import { useCalendar } from '../calendar/context'
import { usePersistentState } from '../hooks/usePersistentState'
import type { EventInput } from '../lib/events'
import { goalProgress, parseGoals, shouldAutoComplete, type CareerGoal, type GoalDraft, type GoalStatus, type ProgressInputs } from '../lib/goals'
import type { Market } from '../lib/markets'
import { GOALS_KEY } from '../lib/storage'

/** Career goals, persisted, with their deadline milestones kept in sync with the Calendar. */
export function useGoals(activeMarket: Market) {
  const [goals, setGoals] = usePersistentState(GOALS_KEY, parseGoals)
  const { events, saveEvent, deleteEvent, settings } = useCalendar()

  const patch = useCallback((id: string, p: Partial<CareerGoal>) => setGoals((prev) => prev.map((g) => (g.id === id ? { ...g, ...p, updatedAt: Date.now() } : g))), [setGoals])

  /** Create or update the goal's milestone event; returns its id. Updates in place — never a duplicate. */
  const upsertMilestone = useCallback(
    async (g: Pick<CareerGoal, 'id' | 'title' | 'deadline' | 'market' | 'calendarEventId'>) => {
      const existing = events.find((e) => e.id === g.calendarEventId)
      const input: EventInput = {
        type: 'milestone',
        title: g.title,
        // Date only: stored as a local calendar date, so Oct 15 stays Oct 15.
        date: g.deadline,
        time: '',
        duration: 60,
        jobId: '',
        company: '',
        role: '',
        market: g.market || activeMarket,
        goalId: g.id,
        interviewId: '',
        notes: existing?.notes ?? '',
        meetingLink: '',
        google: existing?.google ?? null,
      }
      // Keep a synced Google copy in step if this event was synced before.
      const r = await saveEvent(input, existing ? existing.id : null, !!existing?.google && !!settings.account)
      return r.id
    },
    [events, saveEvent, settings.account, activeMarket],
  )

  /** Save a new or edited goal. Target edits keep progress; deadline edits move the same calendar event. */
  const saveGoal = useCallback(
    async (draft: GoalDraft, id: string | null, inCalendar: boolean): Promise<string> => {
      const now = Date.now()
      const existing = id ? goals.find((g) => g.id === id) : undefined
      // Status is changed by its own actions (Complete, Pause…), not by the form; target edits keep progress.
      let goal: CareerGoal = existing
        ? { ...existing, ...draft, status: existing.status, completedAt: existing.completedAt, updatedAt: now }
        : { ...draft, id: crypto.randomUUID(), calendarEventId: '', careerPromptDone: false, createdAt: now, updatedAt: now, completedAt: draft.status === 'completed' ? now : 0 }
      if (goal.progressMode === 'checklist') {
        const all = goal.checklist.length > 0 && goal.checklist.every((c) => c.done)
        if (all && goal.status === 'active') goal = { ...goal, status: 'completed', completedAt: now }
        else if (!all && goal.status === 'completed') goal = { ...goal, status: 'active', completedAt: 0 }
      }
      setGoals((prev) => (existing ? prev.map((g) => (g.id === goal.id ? goal : g)) : [...prev, goal]))
      const hasEvent = !!goal.calendarEventId && events.some((e) => e.id === goal.calendarEventId)
      if (inCalendar && goal.deadline) {
        const eventId = await upsertMilestone(goal)
        if (eventId !== goal.calendarEventId) patch(goal.id, { calendarEventId: eventId })
      } else if (hasEvent) {
        await deleteEvent(goal.calendarEventId)
        patch(goal.id, { calendarEventId: '' })
      }
      return goal.id
    },
    [goals, events, setGoals, upsertMilestone, deleteEvent, patch],
  )

  /** Removing the milestone from the Calendar never deletes the goal. */
  const removeFromCalendar = useCallback(
    async (id: string) => {
      const g = goals.find((x) => x.id === id)
      if (g?.calendarEventId) await deleteEvent(g.calendarEventId)
      patch(id, { calendarEventId: '' })
    },
    [goals, deleteEvent, patch],
  )

  const setStatus = useCallback(
    (id: string, status: GoalStatus) => patch(id, { status, completedAt: status === 'completed' ? Date.now() : status === 'active' ? 0 : (goals.find((g) => g.id === id)?.completedAt ?? 0) }),
    [goals, patch],
  )

  const deleteGoal = useCallback(
    async (id: string) => {
      const g = goals.find((x) => x.id === id)
      setGoals((prev) => prev.filter((x) => x.id !== id))
      if (g?.calendarEventId) await deleteEvent(g.calendarEventId)
    },
    [goals, setGoals, deleteEvent],
  )

  /** Toggle a checkpoint; a checklist goal completes when every checkpoint is done. */
  const toggleCheck = useCallback(
    (id: string, itemId: string) =>
      setGoals((prev) =>
        prev.map((g) => {
          if (g.id !== id) return g
          const checklist = g.checklist.map((c) => (c.id === itemId ? { ...c, done: !c.done } : c))
          const all = checklist.length > 0 && checklist.every((c) => c.done)
          const complete = g.progressMode === 'checklist' && g.status === 'active' && all
          const reopen = g.progressMode === 'checklist' && g.status === 'completed' && !all
          return { ...g, checklist, updatedAt: Date.now(), ...(complete ? { status: 'completed' as const, completedAt: Date.now() } : reopen ? { status: 'active' as const, completedAt: 0 } : {}) }
        }),
      ),
    [setGoals],
  )

  /** Mark automatic goals complete once their real data reaches the target. */
  const reconcile = useCallback(
    (inputs: ProgressInputs) => {
      const due = goals.filter((g) => shouldAutoComplete(g, goalProgress(g, inputs)))
      if (!due.length) return
      const ids = new Set(due.map((g) => g.id))
      setGoals((prev) => prev.map((g) => (ids.has(g.id) && g.status === 'active' ? { ...g, status: 'completed', completedAt: Date.now(), updatedAt: Date.now() } : g)))
    },
    [goals, setGoals],
  )

  return { goals, saveGoal, patch, setStatus, deleteGoal, toggleCheck, removeFromCalendar, reconcile }
}

export type GoalsApi = ReturnType<typeof useGoals>
