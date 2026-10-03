import { useState } from 'react'
import { useCareer } from '../../career/context'
import { errorText, useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { useInterviews } from '../../interview/context'
import { overlap } from '../../lib/careerFacts'
import type { StorySuggestRequest } from '../../lib/schemas'
import { deepDiveCount, DEEP_DIVE_STEPS, STORY_DEPTHS, storyLine, type Story } from '../../lib/stories'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { AutoText, Card, Chip, Empty, EngineNote, ErrorText, LinkButton } from './ui'
import type { WorkspaceCtx } from './types'

type Rec = Awaited<ReturnType<ReturnType<typeof useInterviews>['agent']['suggestStories']>>['recommendations'][number]

/** Stories for this interview. The interview stores only Story Bank ids (plus its own notes). */
export function StoriesSection({ ctx }: { ctx: WorkspaceCtx }) {
  const { t } = useI18n()
  const { mode } = useCareer()
  const api = useInterviews()
  const { iv, jd, job, selectedStories, replyLang, brief } = ctx
  const [picking, setPicking] = useState(false)
  const [recs, setRecs] = useState<{ items: Rec[]; engine: 'ai' | 'demo' } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const available = api.stories.filter((s) => !iv.storyIds.includes(s.id)).sort((a, b) => overlap(storyLine(b), `${iv.role} ${jd}`) - overlap(storyLine(a), `${iv.role} ${jd}`))
  // Suggestions Application Studio already made that aren't in the Story Bank yet.
  const studioStories = (job?.studio?.jdAnalysis?.stories ?? []).filter((s) => !api.stories.some((x) => x.title.trim().toLowerCase() === s.trim().toLowerCase() || overlap(s, x.title) >= 0.8))

  const select = (id: string) => ctx.update({ storyIds: [...new Set([...iv.storyIds, id])] })
  const remove = (id: string) => ctx.update({ storyIds: iv.storyIds.filter((x) => x !== id) })

  const suggest = async () => {
    setBusy(true)
    setError('')
    try {
      const req: StorySuggestRequest = { language: replyLang, interview: brief, jd, stories: api.stories.slice(0, 30).map(storyLine) }
      const r = await api.agent.suggestStories(req)
      const known = new Set(api.stories.map((s) => s.id))
      setRecs({ items: r.recommendations.filter((x) => known.has(x.storyId)), engine: mode === 'claude' ? 'ai' : 'demo' })
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button icon="plus" onClick={() => setPicking((x) => !x)}>
          {t('st2.add')}
        </Button>
        <Button onClick={() => ctx.openStory(null)}>{t('st2.new')}</Button>
        <Button icon="sparkles" loading={busy} disabled={!api.stories.length} onClick={() => void suggest()}>
          {t('st2.suggest')}
        </Button>
      </div>
      <p className="text-[12px] text-ink-3">{t('st2.hint')}</p>
      <ErrorText>{error}</ErrorText>

      {picking && (
        <Card title={t('st2.fromBank')}>
          {available.length === 0 ? (
            <p className="text-[13px] text-ink-3">{t('st2.bankEmpty')}</p>
          ) : (
            <div className="flex flex-col divide-y divide-black/[0.05]">
              {available.map((s) => (
                <div key={s.id} className="flex min-w-0 items-center gap-3 py-2">
                  <span className="min-w-0 flex-1 text-[13.5px] break-words text-ink">{s.title}</span>
                  <LinkButton onClick={() => select(s.id)}>{t('st2.select')}</LinkButton>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {recs && (
        <Card title={t('st2.suggested')} action={<EngineNote engine={recs.engine} />}>
          {recs.items.length === 0 && <p className="text-[13px] text-ink-3">{t('st2.noSuggestions')}</p>}
          <div className="flex flex-col divide-y divide-black/[0.05]">
            {recs.items.map((r) => (
              <div key={r.storyId} className="py-2.5">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="min-w-0 flex-1 text-[14px] font-medium break-words text-ink">{r.title}</span>
                  {iv.storyIds.includes(r.storyId) ? <span className="text-[12px] text-ink-3">✓ {t('gp.selected')}</span> : <LinkButton onClick={() => select(r.storyId)}>{t('st2.select')}</LinkButton>}
                </div>
                <p className="mt-0.5 text-[12.5px] break-words text-ink-2">{r.whyRelevant}</p>
                {r.proves.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {r.proves.map((p) => (
                      <Chip key={p}>{p}</Chip>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {selectedStories.length === 0 ? (
        <Empty>{t('st2.none')}</Empty>
      ) : (
        <div className="flex flex-col gap-3">
          {selectedStories.map((s) => (
            <StoryCard key={s.id} story={s} note={iv.storyNotes[s.id] ?? ''} ctx={ctx} onRemove={() => remove(s.id)} />
          ))}
        </div>
      )}

      {studioStories.length > 0 && (
        <Card title={t('st2.fromStudio')} footer={t('st2.fromStudioHint')}>
          <div className="flex flex-col divide-y divide-black/[0.05]">
            {studioStories.map((s) => (
              <div key={s} className="flex min-w-0 items-center gap-3 py-2">
                <span className="min-w-0 flex-1 text-[13.5px] break-words text-ink">{s}</span>
                <LinkButton onClick={() => ctx.openStory(null, { initial: { title: s.slice(0, 80), summary: s.length > 80 ? s : '', source: 'studio' } })}>+ {t('gp.addToBank')}</LinkButton>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}

function StoryCard({ story, note, ctx, onRemove }: { story: Story; note: string; ctx: WorkspaceCtx; onRemove: () => void }) {
  const { t } = useI18n()
  const api = useInterviews()
  const ready = STORY_DEPTHS.flatMap((d) => (['en', 'zh'] as const).flatMap((l) => story.versions.filter((v) => v.depth === d && v.language === l && v.text.trim() && (v.state === 'confirmed' || v.state === 'locked'))))
  return (
    <div className="min-w-0 rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
      <div className="flex min-w-0 items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold break-words text-ink">{story.title}</p>
          {story.summary && <p className="mt-0.5 text-[13px] break-words text-ink-2">{story.summary}</p>}
        </div>
        <button type="button" aria-label={t('st2.remove')} title={t('st2.remove')} onClick={onRemove} className="grid size-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-black/[0.05] hover:text-ink">
          <Icon name="close" className="size-4" />
        </button>
      </div>
      {story.tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {story.tags.map((x) => (
            <Chip key={x}>{x}</Chip>
          ))}
        </div>
      )}
      <p className="mt-2 text-[12px] text-ink-3">
        {t('st2.deepDive', { n: deepDiveCount(story), m: DEEP_DIVE_STEPS.length })} ·{' '}
        {ready.length ? ready.map((v) => `${v.language.toUpperCase()} ${t(`depth.${v.depth}` as MessageKey)}`).join(', ') : t('st2.noConfirmed')}
      </p>
      <AutoText value={note} onChange={(v) => ctx.update({ storyNotes: { ...ctx.iv.storyNotes, [story.id]: v } })} placeholder={t('st2.notePh')} minRows={1} className="mt-3" />
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
        <LinkButton onClick={() => ctx.openStory(story.id)}>{t('st2.open')}</LinkButton>
        <LinkButton onClick={() => ctx.openStory(story.id, { tab: 'deepdive' })}>{t('st2.deepDiveBtn')}</LinkButton>
        <LinkButton onClick={() => ctx.openStory(story.id, { tab: 'answers' })}>{t('st2.versions')}</LinkButton>
        <LinkButton
          onClick={() => {
            const qid = api.addQuestion({ text: t('st2.practiceQ', { title: story.title }), source: 'manual', company: ctx.iv.company, role: ctx.iv.role, applicationId: ctx.iv.applicationId, interviewId: ctx.iv.id, storyIds: [story.id], lang: ctx.replyLang })
            ctx.goto('practice', qid)
          }}
        >
          {t('st2.practice')}
        </LinkButton>
      </div>
    </div>
  )
}
