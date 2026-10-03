import { useState, type ReactNode } from 'react'
import { useCalendar } from '../../calendar/context'
import { useCareer } from '../../career/context'
import type { GoalsApi } from '../../goals/useGoals'
import { errorText, useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { newFact } from '../../lib/careerFacts'
import { isoDate } from '../../lib/events'
import { cn, formatRelativeDate, normalizeUrl } from '../../lib/format'
import {
  emptyGoal,
  GOAL_CATEGORIES,
  GOAL_TYPES,
  INTERVIEW_SOURCES,
  goalHealth,
  goalProgress,
  pacing,
  type CareerGoal,
  type GoalDraft,
  type GoalStatus,
  type ProgressInputs,
  type ProgressMode,
  type ProgressSource,
} from '../../lib/goals'
import { MARKET_IDS, MARKETS, type Market } from '../../lib/markets'
import { readKey, STRATEGY_KEY, writeKey } from '../../lib/storage'
import { addProposals, parseStrategy } from '../../lib/strategy'
import { useMarket } from '../../market/context'
import { AiModeBadge } from '../ui/AiModeBadge'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Segmented } from '../ui/Segmented'
import { Group, NavButton, Sheet } from '../ui/Sheet'
import { Switch } from '../ui/Switch'
import { GoalProgressBar } from './GoalProgressBar'

interface GoalSheetProps {
  goalId: string | null
  api: GoalsApi
  inputs: ProgressInputs
  onClose: () => void
  onViewInCalendar: (date: string) => void
  onOpenCareerFacts: () => void
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-h-11 items-center gap-4 border-b border-black/[0.06] px-4 last:border-0">
      <span className="w-28 shrink-0 text-[14px] text-ink">{label}</span>
      {children}
    </label>
  )
}
const input = 'min-w-0 flex-1 bg-transparent py-2.5 text-right text-[14px] text-ink placeholder:text-ink-3/70 focus:outline-none'
const select = 'ml-auto max-w-[60%] bg-transparent py-2.5 text-right text-[14px] text-ink focus:outline-none'

/** Automatic progress sources that make sense for a category. */
const sourcesFor = (category: string): ProgressSource[] =>
  category === 'resume' ? ['resume_finalized'] : category === 'interview' ? [...INTERVIEW_SOURCES] : ['applications_applied', 'opportunities_reviewed']

/** "Learn SQL Fundamentals" → "SQL". The user can edit it before adding. */
const skillFromTitle = (title: string) =>
  title
    .replace(/^(learn(ing)?|study|understand|master|get comfortable with|学习|学会|掌握|了解)\s*/i, '')
    .replace(/\s*(fundamentals|basics|essentials|well enough.*|基础|入门|知识).*$/i, '')
    .trim()

/** Create, edit and review one goal. */
export function GoalSheet({ goalId, api, inputs, onClose, onViewInCalendar, onOpenCareerFacts }: GoalSheetProps) {
  const { t, lang, locale } = useI18n()
  const { market: activeMarket } = useMarket()
  const { agent, mode, library, addFacts } = useCareer()
  const { events } = useCalendar()
  const goal = goalId ? api.goals.find((g) => g.id === goalId) : undefined
  const [draft, setDraft] = useState<GoalDraft>(() => (goal ? { ...goal } : emptyGoal()))
  const [inCalendar, setInCalendar] = useState(goal ? !!goal.calendarEventId : true)
  const [nl, setNl] = useState('')
  const [nlBusy, setNlBusy] = useState(false)
  const [nlNote, setNlNote] = useState('')
  const [roleHint, setRoleHint] = useState('')
  const [suggested, setSuggested] = useState<{ items: string[]; picked: Set<number>; engine: 'ai' | 'demo' } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [newCheck, setNewCheck] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [skill, setSkill] = useState(() => skillFromTitle(goal?.title ?? ''))

  const set = <K extends keyof GoalDraft>(k: K, v: GoalDraft[K]) => setDraft((d) => ({ ...d, [k]: v }))
  const valid = !!draft.title.trim() && (draft.progressMode !== 'automatic' || !!draft.progressSource) && (draft.progressSource !== 'resume_finalized' || !!draft.linkedEntityId)
  const live: CareerGoal | undefined = goal && { ...goal, ...draft }
  const progress = live ? goalProgress(live, inputs) : null
  const event = goal?.calendarEventId ? events.find((e) => e.id === goal.calendarEventId) : undefined

  const interpret = async () => {
    setNlBusy(true)
    setNlNote('')
    try {
      const r = await agent.parseGoal({ language: lang, text: nl, today: isoDate(new Date()) })
      const source = r.progressSource === 'none' ? '' : r.progressSource
      setDraft((d) => ({
        ...d,
        title: r.title || d.title,
        description: r.description || d.description,
        type: r.type,
        category: INTERVIEW_SOURCES.includes(source as ProgressSource) ? 'interview' : r.category,
        targetValue: r.targetValue > 0 ? r.targetValue : d.targetValue,
        unit: r.unit,
        deadline: /^\d{4}-\d{2}-\d{2}$/.test(r.deadline) ? r.deadline : '',
        progressSource: source,
        progressMode: source && source !== 'resume_finalized' ? 'automatic' : r.type === 'learning' ? 'checklist' : 'manual',
        market: r.market === 'any' ? '' : r.market,
      }))
      setRoleHint(r.roleHint)
      setNlNote(t(mode === 'claude' ? 'g.interpreted.ai' : 'g.interpreted.demo'))
    } catch (e) {
      setNlNote(errorText(e, t))
    } finally {
      setNlBusy(false)
    }
  }

  const suggest = async () => {
    setError('')
    try {
      const r = await agent.breakdownGoal({ language: lang, title: draft.title, description: draft.description, type: draft.type, category: draft.category })
      setSuggested({ items: r.milestones, picked: new Set(r.milestones.map((_, i) => i)), engine: mode === 'claude' ? 'ai' : 'demo' })
    } catch (e) {
      setError(errorText(e, t))
    }
  }

  const addChecks = (texts: string[]) =>
    setDraft((d) => ({ ...d, checklist: [...d.checklist, ...texts.filter((x) => x.trim()).map((text) => ({ id: crypto.randomUUID(), text: text.trim(), done: false }))], progressMode: 'checklist' }))

  const save = async () => {
    if (!valid || busy) return
    setBusy(true)
    setError('')
    try {
      await api.saveGoal({ ...draft, title: draft.title.trim(), resourceUrl: draft.resourceUrl ? normalizeUrl(draft.resourceUrl) : '' }, goal?.id ?? null, inCalendar)
      // A role named in a goal is only ever a suggestion for Search Strategy — never a preference change.
      if (!goal && roleHint.trim()) {
        const strategy = parseStrategy(readKey(STRATEGY_KEY))
        const m: Market = draft.market || activeMarket
        strategy[m] = addProposals(strategy[m], [{ text: roleHint.trim(), bucket: 'exploring', reason: t('g.roleReason', { goal: draft.title }), from: 'agent' }])
        writeKey(STRATEGY_KEY, strategy)
      }
      onClose()
    } catch (e) {
      setError(errorText(e, t))
      setBusy(false)
    }
  }

  const status = (s: GoalStatus) => goal && api.setStatus(goal.id, s)
  const showCareerPrompt = goal?.status === 'completed' && !goal.careerPromptDone && (goal.type === 'learning' || ['project', 'website', 'portfolio'].includes(goal.category))
  const health = live && progress ? goalHealth(live, progress) : null
  const pace = live && progress && live.progressMode !== 'checklist' && live.type === 'quantity' && live.status === 'active' ? pacing(progress, live.deadline) : null
  const automaticSources = sourcesFor(draft.category)
  const interviewSource = INTERVIEW_SOURCES.includes(draft.progressSource as ProgressSource)
  const resumes = library.resumes.filter((r) => !r.archived)

  return (
    <Sheet
      onClose={onClose}
      labelledBy="goal-title"
      className="sm:max-w-[600px]"
      nav={[
        <NavButton key="l" onClick={onClose}>
          {t('modal.cancel')}
        </NavButton>,
        <h2 key="c" id="goal-title" className="text-[15px] font-semibold text-ink">
          {goal ? t('g.edit') : t('g.new')}
        </h2>,
        <NavButton key="r" strong disabled={!valid || busy} onClick={() => void save()}>
          {goal ? t('modal.done') : t('modal.add')}
        </NavButton>,
      ]}
    >
      <div className="flex flex-col gap-6 overflow-y-auto px-4 pt-5 pb-8 sm:px-5">
        {!goal && (
          <div>
            <div className="flex items-center gap-2 px-1 pb-1.5">
              <label htmlFor="goal-nl" className="flex-1 text-[13px] font-semibold text-ink">
                {t('g.nl')}
              </label>
              <AiModeBadge />
            </div>
            <div className="flex gap-2 rounded-2xl bg-white p-2 shadow-[0_0_0_1px_rgba(0,0,0,0.06)]">
              <textarea
                id="goal-nl"
                rows={2}
                value={nl}
                onChange={(e) => setNl(e.target.value)}
                placeholder={t('g.nlPh')}
                className="min-w-0 flex-1 resize-none bg-transparent px-2 py-1.5 text-[14px] text-ink placeholder:text-ink-3/80 focus:outline-none"
              />
              <Button className="self-end" loading={nlBusy} disabled={!nl.trim()} onClick={() => void interpret()}>
                {t('g.interpret')}
              </Button>
            </div>
            {nlNote && <p className="mt-1.5 px-1 text-[12px] text-ink-3">{nlNote}</p>}
          </div>
        )}

        {goal && progress && (
          <div className="rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
            <GoalProgressBar goal={live!} progress={progress} />
            <p className="mt-2 text-[12.5px] text-ink-3">
              {health && t(`g.health.${health}` as MessageKey)}
              {goal.deadline && ` · ${t('g.due', { date: formatRelativeDate(goal.deadline, t, locale) })}`}
              {goal.status === 'paused' && ` · ${t('g.status.paused')}`}
            </p>
            {pace && <p className="mt-1 text-[12.5px] text-ink-2">{t('g.pace', { remaining: pace.remaining, perDay: pace.perDay })}</p>}
            {health === 'needs_attention' && <p className="mt-1 text-[11.5px] text-ink-3">{t('g.healthHint')}</p>}
          </div>
        )}

        {showCareerPrompt && goal && (
          <div className="rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.08)]">
            <p className="text-[13px] font-semibold text-ink">{t('g.cb.title')}</p>
            {goal.type === 'learning' ? (
              <>
                <p className="mt-1 text-[12.5px] text-ink-3">{t('g.cb.skillHint')}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input value={skill} onChange={(e) => setSkill(e.target.value)} className="min-w-0 flex-1 rounded-lg bg-black/[0.05] px-2.5 py-1.5 text-[13px] text-ink focus:bg-white focus:outline-none" />
                  <Button
                    variant="primary"
                    className="h-8 px-3"
                    disabled={!skill.trim()}
                    onClick={() => {
                      addFacts([newFact({ category: 'skill', subject: '', text: skill.trim(), origin: 'manual' })])
                      api.patch(goal.id, { careerPromptDone: true })
                    }}
                  >
                    {t('g.cb.addToSkills')}
                  </Button>
                  <Button variant="ghost" className="h-8 px-3" onClick={() => api.patch(goal.id, { careerPromptDone: true })}>
                    {t('facts.notNow')}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className="mt-1 text-[12.5px] text-ink-3">{t('g.cb.project')}</p>
                <div className="mt-2 flex gap-2">
                  <Button
                    variant="primary"
                    className="h-8 px-3"
                    onClick={() => {
                      api.patch(goal.id, { careerPromptDone: true })
                      onOpenCareerFacts()
                    }}
                  >
                    {t('g.cb.review')}
                  </Button>
                  <Button variant="ghost" className="h-8 px-3" onClick={() => api.patch(goal.id, { careerPromptDone: true })}>
                    {t('facts.notNow')}
                  </Button>
                </div>
              </>
            )}
          </div>
        )}

        <Group>
          <Row label={t('g.f.title')}>
            <input className={input} value={draft.title} onChange={(e) => set('title', e.target.value)} placeholder={t('g.titlePh')} />
          </Row>
          <div className="px-4 py-2.5">
            <textarea rows={2} value={draft.description} onChange={(e) => set('description', e.target.value)} placeholder={t('g.f.description')} className="block w-full resize-none bg-transparent text-[13.5px] text-ink placeholder:text-ink-3/70 focus:outline-none" />
          </div>
        </Group>

        <Group>
          <div className="flex min-h-11 flex-wrap items-center gap-3 border-b border-black/[0.06] px-4 py-2">
            <span className="w-28 shrink-0 text-[14px] text-ink">{t('g.f.type')}</span>
            <Segmented label={t('g.f.type')} size="sm" value={draft.type} onChange={(v) => set('type', v)} options={GOAL_TYPES.map((x) => ({ value: x, label: t(`g.type.${x}` as MessageKey) }))} />
          </div>
          <Row label={t('g.f.category')}>
            <select
              className={select}
              value={draft.category}
              onChange={(e) => {
                const category = e.target.value as GoalDraft['category']
                // Automatic sources depend on the category; drop one that no longer fits.
                setDraft((d) => ({ ...d, category, ...(d.progressMode === 'automatic' && !sourcesFor(category).includes(d.progressSource as ProgressSource) ? { progressSource: '' } : {}) }))
              }}
            >
              {GOAL_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`gc.${c}` as MessageKey)}
                </option>
              ))}
            </select>
          </Row>
          <div className="flex min-h-11 flex-wrap items-center gap-3 px-4 py-2">
            <span className="w-28 shrink-0 text-[14px] text-ink">{t('g.priority')}</span>
            <Segmented
              label={t('g.priority')}
              size="sm"
              value={draft.priority}
              onChange={(v) => set('priority', v)}
              options={[
                { value: 'focus', label: t('g.focus') },
                { value: 'normal', label: t('g.normal') },
              ]}
            />
          </div>
        </Group>

        <Group title={t('g.f.progress')} footer={draft.progressMode === 'automatic' && draft.progressSource === 'applications_applied' ? t('g.sourceHint') : draft.progressMode === 'automatic' && interviewSource ? t(`g.hint.${draft.progressSource}` as MessageKey) : draft.progressMode === 'manual' ? t('g.manualHint') : undefined}>
          <div className="flex justify-center border-b border-black/[0.06] p-2">
            <Segmented<ProgressMode>
              label={t('g.f.progress')}
              size="sm"
              value={draft.progressMode}
              onChange={(v) => setDraft((d) => ({ ...d, progressMode: v, progressSource: v === 'automatic' ? (d.progressSource || automaticSources[0]) : d.progressSource }))}
              options={(['automatic', 'manual', 'checklist'] as const).map((x) => ({ value: x, label: t(`pm.${x}` as MessageKey) }))}
            />
          </div>
          {draft.progressMode === 'automatic' && (
            <>
              <Row label={t('g.f.source')}>
                <select className={select} value={draft.progressSource} onChange={(e) => set('progressSource', e.target.value as ProgressSource)}>
                  {!draft.progressSource && <option value="">—</option>}
                  {automaticSources.map((s) => (
                    <option key={s} value={s}>
                      {t(`ps.${s}` as MessageKey)}
                    </option>
                  ))}
                </select>
              </Row>
              {draft.progressSource === 'resume_finalized' ? (
                <>
                  <Row label={t('g.f.resume')}>
                    <select className={select} value={draft.linkedEntityId} onChange={(e) => setDraft((d) => ({ ...d, linkedEntityId: e.target.value, linkedEntityType: e.target.value ? 'resume' : '' }))}>
                      <option value="">—</option>
                      {resumes.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </Row>
                  <div className="flex min-h-11 items-center gap-3 px-4 py-2">
                    <span className="flex-1 text-[13.5px] text-ink">{t('g.f.autoComplete')}</span>
                    <Switch label={t('g.f.autoComplete')} checked={draft.autoComplete} onChange={(v) => set('autoComplete', v)} />
                  </div>
                </>
              ) : (
                <>
                  <Row label={t('g.f.target')}>
                    <input type="number" min={1} className={input} value={draft.targetValue} onChange={(e) => set('targetValue', Math.max(1, Number(e.target.value) || 1))} />
                  </Row>
                  <Row label={t('g.f.unit')}>
                    <input className={input} value={draft.unit} onChange={(e) => set('unit', e.target.value)} placeholder={t('g.unitPh')} />
                  </Row>
                  {!interviewSource && <div className="flex min-h-11 flex-wrap items-center gap-3 border-b border-black/[0.06] px-4 py-2">
                    <span className="w-28 shrink-0 text-[14px] text-ink">{t('g.f.market')}</span>
                    <Segmented<Market | ''>
                      label={t('g.f.market')}
                      size="sm"
                      value={draft.market}
                      onChange={(v) => set('market', v)}
                      options={[{ value: '' as Market | '', label: t('g.anyMarket') }, ...MARKET_IDS.map((m) => ({ value: m as Market | '', label: MARKETS[m].label[lang] }))]}
                    />
                  </div>}
                  <Row label={t('g.f.countFrom')}>
                    <input type="date" className={cn(input, 'text-right')} value={draft.countFrom} onChange={(e) => set('countFrom', e.target.value)} />
                  </Row>
                </>
              )}
            </>
          )}
          {draft.progressMode === 'manual' && (
            <>
              <Row label={t('g.f.target')}>
                <input type="number" min={1} className={input} value={draft.targetValue} onChange={(e) => set('targetValue', Math.max(1, Number(e.target.value) || 1))} />
              </Row>
              <div className="flex min-h-11 items-center gap-3 px-4 py-2">
                <span className="w-28 shrink-0 text-[14px] text-ink">{t('g.f.current')}</span>
                <span className="ml-auto flex items-center gap-2">
                  <Button variant="ghost" className="h-8 w-8 px-0" onClick={() => set('currentValue', Math.max(0, draft.currentValue - 1))} aria-label="−">
                    <Icon name="minus" className="size-4" />
                  </Button>
                  <span className="min-w-14 text-center text-[14px] text-ink tabular-nums">
                    {draft.currentValue} / {draft.targetValue}
                  </span>
                  <Button variant="ghost" className="h-8 w-8 px-0" onClick={() => set('currentValue', draft.currentValue + 1)} aria-label="+">
                    <Icon name="plus" className="size-4" />
                  </Button>
                </span>
              </div>
            </>
          )}
          {draft.progressMode === 'checklist' && draft.checklist.length === 0 && <p className="px-4 py-3 text-[12.5px] text-ink-3">{t('g.checklistEmpty')}</p>}
        </Group>

        <Group title={t('g.f.checklist')}>
          {draft.checklist.map((c) => (
            <div key={c.id} className="group flex items-center gap-3 border-b border-black/[0.05] px-4 py-2">
              <input
                type="checkbox"
                checked={c.done}
                onChange={() => {
                  setDraft((d) => ({ ...d, checklist: d.checklist.map((x) => (x.id === c.id ? { ...x, done: !x.done } : x)) }))
                  // Saved goals update immediately; a checklist goal completes when every checkpoint is done.
                  if (goal && goal.checklist.some((x) => x.id === c.id)) api.toggleCheck(goal.id, c.id)
                }}
                className="size-4 accent-[#1d1d1f]"
                aria-label={c.text}
              />
              <input
                value={c.text}
                onChange={(e) => setDraft((d) => ({ ...d, checklist: d.checklist.map((x) => (x.id === c.id ? { ...x, text: e.target.value } : x)) }))}
                className={cn('min-w-0 flex-1 bg-transparent text-[13.5px] focus:outline-none', c.done ? 'text-ink-3 line-through' : 'text-ink')}
              />
              <button type="button" aria-label={t('re.delete')} onClick={() => setDraft((d) => ({ ...d, checklist: d.checklist.filter((x) => x.id !== c.id) }))} className="text-[13px] text-ink-3 opacity-100 hover:text-[#d70015] sm:opacity-0 sm:group-hover:opacity-100">
                ×
              </button>
            </div>
          ))}
          <div className="flex items-center gap-2 px-4 py-2">
            <Icon name="plus" className="size-4 text-ink-3" />
            <input
              value={newCheck}
              onChange={(e) => setNewCheck(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newCheck.trim()) {
                  addChecks([newCheck])
                  setNewCheck('')
                }
              }}
              placeholder={t('g.f.addCheck')}
              className="min-w-0 flex-1 bg-transparent py-1.5 text-[13.5px] text-ink placeholder:text-ink-3 focus:outline-none"
            />
            {draft.title.trim() && (
              <button type="button" onClick={() => void suggest()} className="shrink-0 text-[12.5px] font-medium text-[#0071e3]">
                {t('g.suggest')}
              </button>
            )}
          </div>
        </Group>

        {suggested && (
          <div className="rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.08)]">
            <p className="text-[13px] font-semibold text-ink">
              {t('g.suggested')}
              {suggested.engine === 'demo' && <span className="ml-2 text-[11.5px] font-normal text-ink-3">{t('g.suggestDemo')}</span>}
            </p>
            <div className="mt-2 flex flex-col gap-1">
              {suggested.items.map((s, i) => (
                <label key={i} className="flex items-center gap-2.5 text-[13.5px] text-ink">
                  <input
                    type="checkbox"
                    checked={suggested.picked.has(i)}
                    onChange={() =>
                      setSuggested((x) => {
                        if (!x) return x
                        const picked = new Set(x.picked)
                        if (picked.has(i)) picked.delete(i)
                        else picked.add(i)
                        return { ...x, picked }
                      })
                    }
                    className="accent-[#1d1d1f]"
                  />
                  {s}
                </label>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                variant="primary"
                className="h-8 px-3"
                onClick={() => {
                  addChecks(suggested.items)
                  setSuggested(null)
                }}
              >
                {t('g.addAll')}
              </Button>
              <Button
                className="h-8 px-3"
                disabled={!suggested.picked.size}
                onClick={() => {
                  addChecks(suggested.items.filter((_, i) => suggested.picked.has(i)))
                  setSuggested(null)
                }}
              >
                {t('g.addSelected')}
              </Button>
              <Button variant="ghost" className="h-8 px-3" onClick={() => setSuggested(null)}>
                {t('g.ignore')}
              </Button>
            </div>
          </div>
        )}

        <Group title={t('g.calendar')} footer={!draft.deadline ? t('g.cal.needsDeadline') : undefined}>
          <Row label={t('g.f.deadline')}>
            <input
              type="date"
              value={draft.deadline}
              onChange={(e) => set('deadline', e.target.value)}
              className="ml-auto bg-transparent py-2.5 text-[14px] text-ink focus:outline-none [&::-webkit-calendar-picker-indicator]:ml-1.5 [&::-webkit-calendar-picker-indicator]:opacity-40"
            />
          </Row>
          {draft.deadline && (
            <div className="flex min-h-11 items-center gap-3 px-4 py-2">
              <span className="flex-1 text-[13.5px] text-ink">{t('g.f.inCalendar')}</span>
              <Switch label={t('g.f.inCalendar')} checked={inCalendar} onChange={setInCalendar} />
            </div>
          )}
          {goal && (
            <div className="flex flex-wrap items-center gap-3 border-t border-black/[0.06] px-4 py-2.5 text-[13px]">
              <span className={event ? 'text-ink' : 'text-ink-3'}>{event ? t('g.cal.added') : t('g.cal.notAdded')}</span>
              {event && (
                <>
                  <button type="button" onClick={() => onViewInCalendar(event.date)} className="font-medium text-[#0071e3]">
                    {t('g.cal.view')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void api.removeFromCalendar(goal.id)
                      setInCalendar(false)
                    }}
                    className="font-medium text-ink-3 hover:text-ink"
                  >
                    {t('g.cal.remove')}
                  </button>
                </>
              )}
            </div>
          )}
        </Group>

        <Group>
          <Row label={t('g.f.resource')}>
            <input className={input} inputMode="url" value={draft.resourceUrl} onChange={(e) => set('resourceUrl', e.target.value)} placeholder="https://…" />
          </Row>
          <div className="px-4 py-2.5">
            <textarea rows={2} value={draft.notes} onChange={(e) => set('notes', e.target.value)} placeholder={t('g.f.notes')} className="block w-full resize-none bg-transparent text-[13.5px] text-ink placeholder:text-ink-3/70 focus:outline-none" />
          </div>
        </Group>
        {goal?.resourceUrl && (
          <a href={goal.resourceUrl} target="_blank" rel="noreferrer" className="-mt-4 px-4 text-[12.5px] font-medium text-[#0071e3] hover:underline">
            {t('g.openResource')} ↗
          </a>
        )}

        {error && <p className="text-[13px] text-[#a2524b]">{error}</p>}

        {goal && (
          <div className="flex flex-wrap gap-2">
            {goal.status !== 'completed' && (
              <Button variant="primary" icon="check" onClick={() => status('completed')}>
                {t('g.complete')}
              </Button>
            )}
            {goal.status === 'active' && <Button onClick={() => status('paused')}>{t('g.pause')}</Button>}
            {goal.status === 'paused' && <Button onClick={() => status('active')}>{t('g.resume')}</Button>}
            {(goal.status === 'completed' || goal.status === 'archived') && <Button onClick={() => status('active')}>{t('g.reopen')}</Button>}
            {goal.status !== 'archived' && (
              <Button variant="ghost" onClick={() => status('archived')}>
                {t('g.archive')}
              </Button>
            )}
            <Button
              variant="danger"
              className="ml-auto"
              onClick={() => {
                if (!confirmDelete) return setConfirmDelete(true)
                void api.deleteGoal(goal.id)
                onClose()
              }}
            >
              {confirmDelete ? t('g.deleteConfirm') : t('g.delete')}
            </Button>
          </div>
        )}
      </div>
    </Sheet>
  )
}
