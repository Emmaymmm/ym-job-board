import { useState } from 'react'
import { useCareer } from '../../career/context'
import { errorText, useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { useInterviews } from '../../interview/context'
import { factLine, overlap } from '../../lib/careerFacts'
import type { PrepNotes } from '../../lib/interviews'
import { familyOf } from '../../lib/questions'
import { sectionsToText } from '../../lib/resumes'
import { storyLine } from '../../lib/stories'
import { Button, Spinner } from '../ui/Button'
import { Bullets, Card, Chip, AutoText, EngineNote, ErrorText, LinkButton } from './ui'
import type { WorkspaceCtx } from './types'

const PREP_FIELDS: Array<keyof PrepNotes> = ['whyCompany', 'whyRole', 'research', 'questionsToAsk', 'concerns']

export function GamePlanSection({ ctx }: { ctx: WorkspaceCtx }) {
  const { t, locale } = useI18n()
  const { mode } = useCareer()
  const api = useInterviews()
  const { iv, job, jd, resume, replyLang, brief, relevantFacts } = ctx
  const plan = iv.gamePlan
  const [busy, setBusy] = useState(false)
  const [askBusy, setAskBusy] = useState(false)
  const [error, setError] = useState('')
  const studio = job?.studio?.jdAnalysis
  const bankFamilies = new Set(api.questions.map((q) => q.family))

  // Focused context: this role's facts and the stories closest to the JD (not the whole Career Brain).
  const stories = [...api.stories].sort((a, b) => overlap(storyLine(b), `${iv.role} ${jd}`) - overlap(storyLine(a), `${iv.role} ${jd}`)).slice(0, 20)
  const learned = api.learnings.filter((l) => l.status === 'accepted')

  const generate = async () => {
    setBusy(true)
    setError('')
    try {
      const jdNotes = studio
        ? [...studio.priorities.map((x) => `Priority: ${x}`), ...studio.mustHave.map((x) => `Must have: ${x}`), ...studio.gaps.map((g) => `Gap: ${g.requirement} — ${g.note}`)]
        : []
      const r = await api.agent.gamePlan({
        language: replyLang,
        interview: brief,
        jd,
        jdNotes,
        resumeName: resume?.name ?? '',
        resumeText: resume ? sectionsToText(resume.sections, resume.language) : '',
        facts: relevantFacts.map(factLine),
        stories: stories.map(storyLine),
        studioStories: studio?.stories ?? [],
        studioQuestions: studio?.interviewQuestions ?? [],
        playbook: api.playbook.rules,
        learnings: learned.map((l) => l.rule || l.title),
      })
      // Story ids must exist in the Story Bank; anything else is shown as "not in the Story Bank yet".
      const known = new Set(api.stories.map((s) => s.id))
      const clean = {
        ...r,
        recommendedStories: r.recommendedStories.map((s) => ({ ...s, storyId: known.has(s.storyId) ? s.storyId : '' })),
        likelyQuestions: r.likelyQuestions.map((q) => ({ ...q, storyIds: q.storyIds.filter((id) => known.has(id)) })),
      }
      ctx.update({
        gamePlan: {
          ...clean,
          engine: mode === 'claude' ? 'ai' : 'demo',
          generatedAt: Date.now(),
          basedOn: { jd: !!jd.trim(), resume: resume?.name ?? '', facts: relevantFacts.length, stories: stories.length, studio: !!studio, learnings: learned.length },
        },
        status: iv.status === 'scheduled' ? 'preparing' : iv.status,
      })
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setBusy(false)
    }
  }

  const moreAsk = async () => {
    setAskBusy(true)
    setError('')
    try {
      const r = await api.agent.interviewerQuestions({ language: replyLang, interview: brief, jd, notes: [iv.prep.research, iv.prep.concerns].filter(Boolean).join('\n') })
      if (plan) {
        const have = new Set(plan.questionsToAsk.map((q) => q.question))
        ctx.update({ gamePlan: { ...plan, questionsToAsk: [...plan.questionsToAsk, ...r.questions.filter((q) => !have.has(q.question))] } })
      }
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setAskBusy(false)
    }
  }

  const bankId = (question: string, category: string, storyIds: string[]) =>
    api.addQuestion({ text: question, source: 'ai_predicted', category, company: iv.company, role: iv.role, applicationId: iv.applicationId, interviewId: iv.id, storyIds, lang: replyLang })
  const link = (ids: string[]) => ctx.update({ predictedQuestionIds: [...new Set([...iv.predictedQuestionIds, ...ids])] })
  const addToBank = (question: string, category: string, storyIds: string[]) => link([bankId(question, category, storyIds)])
  const inBank = (q: string) => bankFamilies.has(familyOf(q, iv.company).key)
  const setPrep = (k: keyof PrepNotes, v: string) => ctx.update({ prep: { ...iv.prep, [k]: v } })

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" icon="sparkles" loading={busy} onClick={() => void generate()}>
          {plan ? t('gp.regenerate') : t('gp.generate')}
        </Button>
        {!jd.trim() && <span className="text-[12.5px] text-ink-3">{t('gp.noJd')}</span>}
        {plan && (
          <span className="text-[12px] text-ink-3">
            {new Date(plan.generatedAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })} · <EngineNote engine={plan.engine} />
          </span>
        )}
      </div>
      {busy && (
        <p className="flex items-center gap-2 text-[13px] text-ink-2">
          <Spinner className="text-ink-3" />
          {t('gp.generating')}
        </p>
      )}
      <ErrorText>{error}</ErrorText>
      <p className="text-[12px] leading-relaxed text-ink-3">{t('gp.hedge')}</p>

      {plan && (
        <>
          <p className="text-[12.5px] text-ink-2">
            {t('gp.basedOn')}:{' '}
            {[
              plan.basedOn.jd ? t('gp.src.jd') : '',
              plan.basedOn.resume ? t('gp.src.resume', { name: plan.basedOn.resume }) : '',
              t('gp.src.facts', { n: plan.basedOn.facts }),
              t('gp.src.stories', { n: plan.basedOn.stories }),
              plan.basedOn.studio ? t('gp.src.studio') : '',
              plan.basedOn.learnings ? t('gp.src.learnings', { n: plan.basedOn.learnings }) : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>

          {plan.engine === 'demo' && <p className="rounded-xl bg-black/[0.04] px-3 py-2 text-[12.5px] leading-relaxed text-ink-2">{t('gp.demoNote')}</p>}

          {/* The most important answer: what to talk about. */}
          <section className="rounded-2xl bg-ink p-5 text-white">
            <h3 className="text-[17px] font-semibold tracking-[-0.01em]">{t('gp.whatToUse')}</h3>
            <p className="mt-0.5 text-[12.5px] text-white/60">{t('gp.whatToUseHint')}</p>
            {plan.recommendedStories.length === 0 && <p className="mt-3 text-[13.5px] text-white/70">{t('gp.noStories')}</p>}
            <ol className="mt-4 flex flex-col gap-4">
              {plan.recommendedStories.map((s, i) => {
                const selected = !!s.storyId && iv.storyIds.includes(s.storyId)
                return (
                  <li key={i} className="min-w-0">
                    <p className="text-[15px] font-semibold break-words">
                      {i + 1}. {s.title}
                    </p>
                    {s.proves.length > 0 && (
                      <div className="mt-1">
                        <p className="text-[12px] text-white/60">{t('gp.useFor')}</p>
                        <ul className="mt-0.5 flex flex-col gap-0.5 text-[13.5px]">
                          {s.proves.map((p, j) => (
                            <li key={j} className="break-words">
                              – {p}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <p className="mt-1.5 text-[12.5px] leading-relaxed break-words text-white/75">
                      <span className="text-white/55">{t('gp.why')}: </span>
                      {s.whyRelevant}
                    </p>
                    {s.questions.length > 0 && (
                      <p className="mt-1 text-[12.5px] leading-relaxed break-words text-white/75">
                        <span className="text-white/55">{t('gp.answers')}: </span>
                        {s.questions.join(' / ')}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-4">
                      {s.storyId ? (
                        <>
                          <button
                            type="button"
                            onClick={() => ctx.update({ storyIds: selected ? iv.storyIds.filter((x) => x !== s.storyId) : [...iv.storyIds, s.storyId] })}
                            className="text-[12.5px] font-medium text-white underline-offset-2 hover:underline"
                          >
                            {selected ? `✓ ${t('gp.selected')}` : t('gp.select')}
                          </button>
                          <button type="button" onClick={() => ctx.openStory(s.storyId)} className="text-[12.5px] font-medium text-white/70 hover:text-white">
                            {t('gp.openStory')}
                          </button>
                        </>
                      ) : (
                        <button type="button" onClick={() => ctx.openStory(null, { initial: { title: s.title, summary: s.whyRelevant, tags: s.proves, source: 'game_plan' } })} className="text-[12.5px] font-medium text-white underline-offset-2 hover:underline">
                          + {t('gp.addToBank')}
                        </button>
                      )}
                    </div>
                  </li>
                )
              })}
            </ol>
          </section>

          <div className="grid gap-4 md:grid-cols-2">
            <Card title={t('gp.testing')}>
              <Bullets items={plan.testing} />
            </Card>
            <Card title={t('gp.focus')}>
              <Bullets
                items={plan.focusAreas.map((f) => (
                  <>
                    <span className="font-medium">{f.area}</span>
                    {f.why && <span className="text-ink-2"> — {f.why}</span>}
                  </>
                ))}
              />
            </Card>
            <Card title={t('gp.priorities')}>
              <ol className="flex flex-col gap-1.5 text-[13.5px] leading-relaxed text-ink">
                {plan.preparationPriorities.map((p, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="w-4 shrink-0 text-ink-3 tabular-nums">{i + 1}</span>
                    <span className="min-w-0 break-words">{p}</span>
                  </li>
                ))}
              </ol>
            </Card>
            <Card title={t('gp.weak')}>
              {plan.potentialWeakSpots.length ? (
                <Bullets
                  items={plan.potentialWeakSpots.map((w) => (
                    <>
                      <span className="font-medium">{w.topic}</span>
                      <span className="text-ink-2"> — {w.howToPrepare}</span>
                    </>
                  ))}
                />
              ) : (
                <p className="text-[13px] text-ink-3">{t('gp.noWeak')}</p>
              )}
            </Card>
          </div>

          <Card
            title={t('gp.likely')}
            action={
              <LinkButton
                onClick={() => link(plan.likelyQuestions.filter((q) => !inBank(q.question)).map((q) => bankId(q.question, q.category, q.storyIds)))}
                disabled={plan.likelyQuestions.every((q) => inBank(q.question))}
              >
                {t('gp.addAll')}
              </LinkButton>
            }
          >
            <div className="flex flex-col divide-y divide-black/[0.05]">
              {plan.likelyQuestions.map((q, i) => (
                <div key={i} className="flex min-w-0 flex-wrap items-start gap-x-3 gap-y-1 py-2.5">
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="text-[14px] break-words text-ink">{q.question}</p>
                    <p className="mt-0.5 text-[12px] break-words text-ink-3">{q.why}</p>
                  </div>
                  <Chip>{t(`qc.${q.category}` as MessageKey)}</Chip>
                  {inBank(q.question) ? (
                    <span className="text-[12px] text-ink-3">{t('gp.inBank')}</span>
                  ) : (
                    <LinkButton onClick={() => addToBank(q.question, q.category, q.storyIds)}>{t('gp.add')}</LinkButton>
                  )}
                </div>
              ))}
            </div>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card
              title={t('gp.ask')}
              action={
                <LinkButton onClick={() => void moreAsk()} disabled={askBusy}>
                  {askBusy ? <Spinner className="size-3.5" /> : t('gp.moreAsk')}
                </LinkButton>
              }
            >
              <div className="flex flex-col gap-2">
                {plan.questionsToAsk.map((q, i) => (
                  <div key={i} className="min-w-0">
                    <p className="text-[11.5px] text-ink-3">{t(`ask.${q.category}` as MessageKey)}</p>
                    <p className="text-[13.5px] break-words text-ink">{q.question}</p>
                  </div>
                ))}
              </div>
              <LinkButton className="mt-3" onClick={() => setPrep('questionsToAsk', [iv.prep.questionsToAsk, ...plan.questionsToAsk.map((q) => `- ${q.question}`)].filter(Boolean).join('\n'))}>
                {t('gp.copyToNotes')}
              </LinkButton>
            </Card>
            <Card title={t('gp.avoid')}>
              <Bullets items={plan.avoidOverExplaining} />
            </Card>
          </div>
        </>
      )}

      <Card title={t('gp.prepNotes')} footer={t('gp.prepHint')}>
        <div className="flex flex-col gap-3">
          {PREP_FIELDS.map((k) => (
            <div key={k}>
              <label htmlFor={`prep-${k}`} className="text-[12.5px] font-medium text-ink-2">
                {t(`prep.f.${k}` as MessageKey)}
              </label>
              <AutoText id={`prep-${k}`} value={iv.prep[k]} onChange={(v) => setPrep(k, v)} minRows={2} className="mt-1" />
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
