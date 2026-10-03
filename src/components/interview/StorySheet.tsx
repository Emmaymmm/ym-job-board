import { useState } from 'react'
import { useCareer } from '../../career/context'
import { errorText, useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { useInterviews } from '../../interview/context'
import { factLine } from '../../lib/careerFacts'
import { cn } from '../../lib/format'
import type { ContentState } from '../../lib/resumes'
import {
  DEEP_DIVE_STEPS,
  deepDiveCount,
  isDeveloped,
  newStory,
  STORY_DEPTHS,
  storyUpdateAvailable,
  versionOf,
  type DeepDiveStep,
  type Story,
  type StoryDepth,
  type StoryLang,
  type StoryVersion,
} from '../../lib/stories'
import { FactPicker } from '../resume/FactPicker'
import { ProposalActions } from '../resume/ResumeEditor'
import { AiModeBadge } from '../ui/AiModeBadge'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Segmented } from '../ui/Segmented'
import { Group, NavButton, Sheet } from '../ui/Sheet'
import { AutoText, Bullets, EngineNote, ErrorText, LinkButton } from './ui'
import { VersionEditor } from './VersionEditor'

type Tab = 'details' | 'deepdive' | 'answers'

interface StorySheetProps {
  storyId: string | null
  /** Prefill for a new story (e.g. from an Application Studio suggestion). */
  initial?: Partial<Story>
  initialTab?: Tab
  onClose: () => void
  onCreated?: (id: string) => void
  /** Practise this story in the current interview. */
  onPractice?: (story: Story) => void
}

/** One Story Bank story: details and linked facts, guided Deep Dive, answer versions. */
export function StorySheet({ storyId, initial, initialTab, onClose, onCreated, onPractice }: StorySheetProps) {
  const { t } = useI18n()
  const { facts } = useCareer()
  const { stories, setStories, interviews, updateInterview } = useInterviews()
  const [id, setId] = useState<string | null>(storyId)
  const story = id ? stories.find((s) => s.id === id) : undefined
  const [tab, setTab] = useState<Tab>(initialTab ?? 'details')
  const [draft, setDraft] = useState({ title: initial?.title ?? '', summary: initial?.summary ?? '', tags: (initial?.tags ?? []).join(', ') })
  const [picker, setPicker] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const update = (fn: (s: Story) => Story) => id && setStories((prev) => prev.map((s) => (s.id === id ? { ...fn(s), updatedAt: Date.now() } : s)))

  const create = () => {
    const s = newStory({ title: draft.title.trim(), summary: draft.summary.trim(), tags: splitTags(draft.tags), source: initial?.source ?? 'manual', factIds: initial?.factIds ?? [] })
    setStories((prev) => [...prev, s])
    setId(s.id)
    setTab('deepdive')
    onCreated?.(s.id)
  }

  const remove = () => {
    if (!story) return
    setStories((prev) => prev.filter((s) => s.id !== story.id))
    // Interviews store only ids; drop the reference.
    for (const iv of interviews) if (iv.storyIds.includes(story.id)) updateInterview(iv.id, { storyIds: iv.storyIds.filter((x) => x !== story.id) })
    onClose()
  }

  return (
    <Sheet
      onClose={onClose}
      labelledBy="story-title"
      className="sm:max-w-[680px]"
      nav={[
        <NavButton key="l" onClick={onClose}>
          {story ? t('modal.done') : t('modal.cancel')}
        </NavButton>,
        <h2 key="c" id="story-title" className="max-w-[46vw] truncate text-[15px] font-semibold text-ink">
          {story ? story.title : t('sb.new')}
        </h2>,
        story ? (
          <span key="r" />
        ) : (
          <NavButton key="r" strong disabled={!draft.title.trim()} onClick={create}>
            {t('modal.add')}
          </NavButton>
        ),
      ]}
    >
      {story && (
        <div className="flex justify-center border-b border-black/[0.06] px-3 py-2">
          <Segmented<Tab>
            label={t('sb.tabs')}
            size="sm"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'details', label: t('sb.tab.details') },
              { value: 'deepdive', label: t('sb.tab.deepdive') },
              { value: 'answers', label: t('sb.tab.answers') },
            ]}
          />
        </div>
      )}
      <div className="flex flex-col gap-5 overflow-y-auto px-4 py-5">
        {(!story || tab === 'details') && (
          <>
            <Group>
              <label className="flex min-h-11 items-center gap-4 border-b border-black/[0.06] px-4">
                <span className="w-20 shrink-0 text-[14px] text-ink">{t('sb.f.title')}</span>
                <input
                  className="min-w-0 flex-1 bg-transparent py-2.5 text-right text-[14px] text-ink placeholder:text-ink-3/70 focus:outline-none"
                  value={story ? story.title : draft.title}
                  placeholder={t('sb.titlePh')}
                  onChange={(e) => (story ? update((s) => ({ ...s, title: e.target.value })) : setDraft((d) => ({ ...d, title: e.target.value })))}
                />
              </label>
              <label className="flex min-h-11 items-center gap-4 px-4">
                <span className="w-20 shrink-0 text-[14px] text-ink">{t('sb.f.tags')}</span>
                <input
                  className="min-w-0 flex-1 bg-transparent py-2.5 text-right text-[14px] text-ink placeholder:text-ink-3/70 focus:outline-none"
                  value={story ? story.tags.join(', ') : draft.tags}
                  placeholder={t('sb.tagsPh')}
                  onChange={(e) => (story ? update((s) => ({ ...s, tags: splitTags(e.target.value, true) })) : setDraft((d) => ({ ...d, tags: e.target.value })))}
                />
              </label>
            </Group>
            <div>
              <p className="px-1 pb-1.5 text-[12px] font-medium tracking-wide text-ink-3 uppercase">{t('sb.f.summary')}</p>
              <AutoText
                value={story ? story.summary : draft.summary}
                onChange={(v) => (story ? update((s) => ({ ...s, summary: v })) : setDraft((d) => ({ ...d, summary: v })))}
                placeholder={t('sb.summaryPh')}
                minRows={2}
                className="bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.04)]"
              />
            </div>
            {story && (
              <Group title={t('sb.facts')} footer={t('sb.factsHint')}>
                {story.factIds.length === 0 && <p className="px-4 py-3 text-[13px] text-ink-3">{t('sb.noFacts')}</p>}
                {facts
                  .filter((f) => story.factIds.includes(f.id))
                  .map((f) => (
                    <div key={f.id} className="flex min-h-11 items-center gap-3 border-b border-black/[0.06] px-4 py-2">
                      <span className="min-w-0 flex-1 text-[13.5px] break-words text-ink">
                        {f.subject && <span className="text-ink-3">{f.subject} · </span>}
                        {f.text}
                      </span>
                      <button type="button" aria-label={t('sb.unlink')} onClick={() => update((s) => ({ ...s, factIds: s.factIds.filter((x) => x !== f.id) }))} className="text-ink-3 hover:text-ink">
                        <Icon name="close" className="size-3.5" />
                      </button>
                    </div>
                  ))}
                <button type="button" onClick={() => setPicker(true)} className="w-full px-4 py-2.5 text-left text-[13.5px] font-medium text-[#0071e3]">
                  + {t('sb.linkFacts')}
                </button>
              </Group>
            )}
            {story && (
              <div className="flex flex-wrap gap-3">
                {onPractice && (
                  <Button icon="chat" onClick={() => onPractice(story)}>
                    {t('sb.practice')}
                  </Button>
                )}
                <Button variant="danger" onClick={() => (confirmDelete ? remove() : setConfirmDelete(true))}>
                  {t(confirmDelete ? 'sb.deleteConfirm' : 'sb.delete')}
                </Button>
              </div>
            )}
          </>
        )}
        {story && tab === 'deepdive' && <DeepDive story={story} update={update} />}
        {story && tab === 'answers' && <Answers story={story} update={update} />}
      </div>
      {picker && story && (
        <FactPicker
          selected={story.factIds}
          onClose={() => setPicker(false)}
          onDone={(ids) => {
            update((s) => ({ ...s, factIds: ids }))
            setPicker(false)
          }}
        />
      )}
    </Sheet>
  )
}

type Updater = (fn: (s: Story) => Story) => void

/** Guided Deep Dive: surfaces the real experience; possible new facts become proposals only. */
function DeepDive({ story, update }: { story: Story; update: Updater }) {
    const { t, lang } = useI18n()
    const { facts, propose, proposals, confirmProposal, dismissProposal, mode } = useCareer()
    const { agent } = useInterviews()
    const [step, setStep] = useState(() => Math.max(0, DEEP_DIVE_STEPS.findIndex((k) => !story.deepDive[k]?.trim())))
    const [all, setAll] = useState(false)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [result, setResult] = useState<{ followUps: string[]; missing: string[]; engine: 'ai' | 'demo' } | null>(null)
    const [answers, setAnswers] = useState<Record<number, string>>({})
    const context = `story:${story.id}`
    const mine = proposals.filter((p) => p.context === context)
    const setNote = (k: DeepDiveStep, v: string) => update((s) => ({ ...s, deepDive: { ...s.deepDive, [k]: v } }))
    const count = deepDiveCount(story)

    const ask = async () => {
      setBusy(true)
      setError('')
      try {
        const linked = facts.filter((f) => story.factIds.includes(f.id) || (story.title && f.subject && story.title.toLowerCase().includes(f.subject.toLowerCase())))
        const r = await agent.deepDive({
          language: lang,
          story: { title: story.title, summary: story.summary },
          notes: DEEP_DIVE_STEPS.map((k) => ({ step: k, prompt: t(`dd.q.${k}` as MessageKey), answer: story.deepDive[k] ?? '' })),
          facts: linked.map(factLine),
        })
        // Possible new facts are proposals only — never saved until the user confirms.
        for (const f of r.possibleFacts) propose({ text: f.text, category: f.category, subject: f.subject || story.title, context, unitRef: null, trackHint: '' })
        setResult({ followUps: r.followUps, missing: r.missing, engine: mode === 'claude' ? 'ai' : 'demo' })
      } catch (e) {
        setError(errorText(e, t))
      } finally {
        setBusy(false)
      }
    }

    const stepView = (k: DeepDiveStep, i: number) => (
      <div key={k}>
        <label htmlFor={`dd-${k}`} className="block text-[13.5px] font-medium text-ink">
          <span className="mr-2 text-[12px] font-normal text-ink-3 tabular-nums">{i + 1}</span>
          {t(`dd.q.${k}` as MessageKey)}
        </label>
        <AutoText id={`dd-${k}`} value={story.deepDive[k] ?? ''} onChange={(v) => setNote(k, v)} minRows={2} className="mt-1.5 bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.04)]" />
      </div>
    )

    return (
      <>
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-[12.5px] leading-relaxed text-ink-3">{t('dd.intro')}</p>
          <Segmented<'step' | 'all'>
            label={t('dd.view')}
            size="sm"
            value={all ? 'all' : 'step'}
            onChange={(v) => setAll(v === 'all')}
            options={[
              { value: 'step', label: t('dd.guided') },
              { value: 'all', label: t('dd.all') },
            ]}
          />
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-black/[0.06]">
          <div className="h-full rounded-full bg-ink/70 transition-all" style={{ width: `${(count / DEEP_DIVE_STEPS.length) * 100}%` }} />
        </div>
        {all ? (
          <div className="flex flex-col gap-4">{DEEP_DIVE_STEPS.map(stepView)}</div>
        ) : (
          <div className="flex flex-col gap-3">
            {stepView(DEEP_DIVE_STEPS[step], step)}
            <div className="flex items-center gap-3">
              <Button className="h-8 px-3" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
                {t('dd.prev')}
              </Button>
              <span className="text-[12px] text-ink-3 tabular-nums">
                {step + 1} / {DEEP_DIVE_STEPS.length}
              </span>
              <Button className="h-8 px-3" disabled={step === DEEP_DIVE_STEPS.length - 1} onClick={() => setStep((s) => s + 1)}>
                {t('dd.next')}
              </Button>
            </div>
          </div>
        )}

        <div className="rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
          <div className="flex flex-wrap items-center gap-3">
            <Button icon="sparkles" loading={busy} disabled={count === 0} onClick={() => void ask()}>
              {t('dd.ask')}
            </Button>
            <AiModeBadge />
          </div>
          <p className="mt-2 text-[12px] text-ink-3">{t('dd.askHint')}</p>
          <ErrorText>{error}</ErrorText>
          {result && (
            <div className="mt-3 flex flex-col gap-3">
              <EngineNote engine={result.engine} />
              {result.followUps.map((q, i) => (
                <div key={i} className="rounded-xl bg-[#f5f5f7] p-3">
                  <p className="text-[13.5px] font-medium text-ink">{q}</p>
                  <AutoText value={answers[i] ?? ''} onChange={(v) => setAnswers((a) => ({ ...a, [i]: v }))} minRows={2} className="mt-2 bg-white" />
                  <LinkButton
                    className="mt-1.5"
                    disabled={!answers[i]?.trim()}
                    onClick={() => {
                      update((s) => ({ ...s, deepDive: { ...s.deepDive, more: [s.deepDive.more, `${q}\n${answers[i].trim()}`].filter(Boolean).join('\n\n') } }))
                      setAnswers((a) => ({ ...a, [i]: '' }))
                    }}
                  >
                    {t('dd.addAnswer')}
                  </LinkButton>
                </div>
              ))}
              {result.missing.length > 0 && (
                <div>
                  <p className="text-[12px] font-medium text-ink-3">{t('dd.stillMissing')}</p>
                  <Bullets items={result.missing} className="mt-1 text-[13px]" />
                </div>
              )}
              {!result.followUps.length && !result.missing.length && <p className="text-[13px] text-ink-3">{t('dd.nothingMissing')}</p>}
            </div>
          )}
        </div>

        {mine.map((p) => (
          <div key={p.id} className="rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
            <p className="text-[12px] font-medium text-ink">{t('dd.possibleFact')}</p>
            <p className="mt-1 text-[13.5px] text-ink-2">“{p.text}”</p>
            <p className="mt-0.5 text-[12px] text-ink-3">{t('dd.possibleFactHint')}</p>
            <ProposalActions
              text={p.text}
              onConfirm={(text) => {
                const fact = confirmProposal(p.id, text === p.text ? undefined : { text })
                if (fact) update((s) => ({ ...s, factIds: [...new Set([...s.factIds, fact.id])] }))
              }}
              onDismiss={() => dismissProposal(p.id)}
            />
          </div>
        ))}
      </>
    )
}

/** Answer versions: each language × depth is independent wording with its own state. */
function Answers({ story, update }: { story: Story; update: Updater }) {
    const { t, lang } = useI18n()
    const { facts, mode } = useCareer()
    const { agent, playbook } = useInterviews()
    const isClaude = mode === 'claude'
    const [language, setLanguage] = useState<StoryLang>(lang)
    const [depth, setDepth] = useState<StoryDepth>('60s')
    const v = versionOf(story, language, depth)
    const linked = facts.filter((f) => story.factIds.includes(f.id))

    const setVersion = (fn: (v: StoryVersion) => StoryVersion) =>
      update((s) => {
        const cur = versionOf(s, language, depth) ?? { id: crypto.randomUUID(), language, depth, text: '', state: 'draft' as ContentState, suggestion: null, basedOnFactIds: s.factIds, writtenAt: Date.now(), engine: 'manual' as const, updatedAt: Date.now() }
        const next = { ...fn(cur), updatedAt: Date.now() }
        return { ...s, versions: s.versions.some((x) => x.id === cur.id) ? s.versions.map((x) => (x.id === cur.id ? next : x)) : [...s.versions, next] }
      })

    const notes = () => DEEP_DIVE_STEPS.map((k) => ({ step: k, prompt: t(`dd.q.${k}` as MessageKey), answer: story.deepDive[k] ?? '' })).filter((n) => n.answer.trim())

    const generate = async () => {
      const r = await agent.storyVersion({ language, depth, story: { title: story.title, summary: story.summary }, notes: notes(), facts: linked.map(factLine), playbook: playbook.rules })
      const engine = isClaude ? 'ai' : 'demo'
      // Confirmed or locked wording is never replaced: the new text becomes a suggestion.
      setVersion((cur) =>
        cur.state === 'confirmed' || cur.state === 'locked'
          ? { ...cur, suggestion: { text: r.text, reasons: r.notes ? [{ dimension: 'structure', note: r.notes }] : [], engine, createdAt: Date.now() } }
          : { ...cur, text: r.text, state: 'draft', engine, basedOnFactIds: story.factIds, writtenAt: Date.now(), suggestion: null },
      )
    }

    const optimize = async () => {
      if (!v) return
      const r = await agent.optimizeAnswer({ language, kind: 'story', question: '', text: v.text, facts: linked.map(factLine), playbook: playbook.rules, job: null })
      setVersion((cur) => ({ ...cur, suggestion: { text: r.text, reasons: r.reasons, engine: isClaude ? 'ai' : 'demo', createdAt: Date.now() } }))
    }

    return (
      <>
        <div className="flex flex-wrap items-center gap-3">
          <Segmented<StoryLang>
            label={t('sb.lang')}
            size="sm"
            value={language}
            onChange={setLanguage}
            options={[
              { value: 'en', label: 'English' },
              { value: 'zh', label: '中文' },
            ]}
          />
          <div className="-mx-1 max-w-full overflow-x-auto px-1">
            <Segmented<StoryDepth> label={t('sb.depth')} size="sm" value={depth} onChange={setDepth} options={STORY_DEPTHS.map((d) => ({ value: d, label: t(`depth.${d}` as MessageKey) }))} />
          </div>
        </div>
        <p className="text-[12px] leading-relaxed text-ink-3">{t('sb.versionsHint')}</p>
        {!isDeveloped(story) && <p className="text-[12.5px] text-ink-2">{t('sb.developFirst', { n: deepDiveCount(story) })}</p>}
        <div className="flex flex-wrap gap-1.5">
          {STORY_DEPTHS.map((d) => {
            const x = versionOf(story, language, d)
            return (
              <span key={d} className={cn('rounded-full px-2.5 py-0.5 text-[11.5px]', x?.text.trim() ? 'bg-black/[0.06] text-ink-2' : 'text-ink-3')}>
                {t(`depth.${d}` as MessageKey)} · {x?.text.trim() ? t(`cs.${x.state}` as MessageKey) : '—'}
              </span>
            )
          })}
        </div>
        <VersionEditor
          key={`${language}-${depth}`}
          text={v?.text ?? ''}
          state={v?.state ?? 'draft'}
          suggestion={v?.suggestion ?? null}
          updateAvailable={v ? storyUpdateAvailable(story, v, facts) : false}
          placeholder={t('sb.versionPh')}
          onText={(text) => setVersion((cur) => ({ ...cur, text, state: cur.state === 'needs_review' ? 'confirmed' : cur.state, engine: cur.text ? cur.engine : 'manual' }))}
          onState={(state) => setVersion((cur) => ({ ...cur, state, ...(state === 'confirmed' ? { basedOnFactIds: story.factIds, writtenAt: Date.now() } : {}) }))}
          onAccept={(text) => setVersion((cur) => ({ ...cur, text, state: cur.state === 'locked' ? 'locked' : 'confirmed', suggestion: null, basedOnFactIds: story.factIds, writtenAt: Date.now() }))}
          onReject={() => setVersion((cur) => ({ ...cur, suggestion: null }))}
          onOptimize={optimize}
          onGenerate={notes().length ? generate : undefined}
          generateLabel={t(v?.text.trim() ? 'sb.regenerate' : 'sb.generate')}
        />
      </>
    )
}

function splitTags(s: string, keepTrailing = false): string[] {
  const parts = s.split(/[,，、]/).map((x) => x.trim())
  return keepTrailing ? parts.filter((x, i) => x || i === parts.length - 1) : parts.filter(Boolean)
}
