import { useState } from 'react'
import { useCareer } from '../../career/context'
import { errorText, useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { useInterviews } from '../../interview/context'
import { collectObservations, detectPatterns, PATTERN_MIN_ANSWERS, PATTERN_MIN_CONTEXTS, PLAYBOOK_RULE, shouldPropose, validatePattern, type Pattern } from '../../lib/learnings'
import { ISSUE_KEYS, type IssueKey } from '../../lib/schemas'
import { Button } from '../ui/Button'
import { Bullets, Card, Empty, EngineNote, ErrorText, LinkButton } from './ui'

/**
 * Recurring patterns across interviews and practice. One answer is only a
 * session observation; Playbook changes happen only when the user accepts.
 */
export function LearningsPanel() {
  const { t, lang } = useI18n()
  const { mode } = useCareer()
  const api = useInterviews()
  const [ai, setAi] = useState<Record<string, { title: string; suggestion: string; rule: string }> | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const obs = collectObservations(api.practice, api.reviews)
  const patterns = detectPatterns(obs)
  const open = patterns.filter((p) => shouldPropose(p, api.learnings))
  const accepted = api.learnings.filter((l) => l.status === 'accepted')
  const below = ISSUE_KEYS.map((k) => ({ k, n: new Set(obs.filter((o) => o.issue === k).map((o) => o.id)).size })).filter((x) => x.n > 0 && !patterns.some((p) => p.issue === x.k))

  const askClaude = async () => {
    setBusy(true)
    setError('')
    try {
      const r = await api.agent.detectPatterns({ language: lang, observations: obs.map((o) => `[${o.id}] (${o.context}) ${o.issue} — ${o.question.slice(0, 100)}`) })
      // Claude's patterns must meet the same evidence threshold, from real observation ids.
      const valid = Object.fromEntries(r.patterns.filter((p) => validatePattern(p.evidenceIds, obs, p.issue)).map((p) => [p.issue, { title: p.title, suggestion: p.suggestion, rule: p.playbookRule }]))
      setAi(valid)
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setBusy(false)
    }
  }

  const decide = (p: Pattern, status: 'accepted' | 'dismissed') => {
    const rule = ai?.[p.issue]?.rule || PLAYBOOK_RULE[p.issue][lang]
    const id = crypto.randomUUID()
    api.setLearnings((prev) => [
      ...prev.filter((l) => l.issue !== p.issue),
      { id, kind: 'pattern', issue: p.issue, title: ai?.[p.issue]?.title || t(`issue.${p.issue}` as MessageKey), rule, evidenceIds: p.evidence.map((e) => e.id), status, createdAt: Date.now(), updatedAt: Date.now() },
    ])
    if (status !== 'accepted') return
    // Only now does the Playbook change.
    api.setPlaybook((pb) => (pb.rules.includes(rule) ? pb : { rules: [...pb.rules, rule] }))
    const ivIds = new Set(p.evidence.filter((e) => e.source === 'interview').map((e) => e.context))
    for (const iv of api.interviews) if (ivIds.has(iv.id)) api.updateInterview(iv.id, { learningIds: [...iv.learningIds, id] })
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-[12.5px] leading-relaxed text-ink-3">{t('ln.intro', { a: PATTERN_MIN_ANSWERS, c: PATTERN_MIN_CONTEXTS })}</p>
      {mode === 'claude' && obs.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <Button icon="sparkles" loading={busy} onClick={() => void askClaude()}>
            {t('ln.ask')}
          </Button>
          {ai && <EngineNote engine="ai" />}
        </div>
      )}
      <ErrorText>{error}</ErrorText>

      {open.length === 0 && <Empty>{obs.length ? t('ln.none') : t('ln.empty')}</Empty>}
      {open.map((p) => (
        <PatternCard key={p.issue} p={p} ai={ai?.[p.issue]} onAccept={() => decide(p, 'accepted')} onDismiss={() => decide(p, 'dismissed')} />
      ))}

      {below.length > 0 && (
        <Card title={t('ln.notYet')} footer={t('ln.notYetHint')}>
          <Bullets items={below.map((x) => t('ln.seen', { issue: t(`issue.${x.k}` as MessageKey), n: x.n }))} />
        </Card>
      )}

      {accepted.length > 0 && (
        <Card title={t('ln.accepted')}>
          <Bullets items={accepted.map((l) => `${l.title} — ${l.rule}`)} />
        </Card>
      )}
    </div>
  )
}

function PatternCard({ p, ai, onAccept, onDismiss }: { p: Pattern; ai?: { title: string; suggestion: string; rule: string }; onAccept: () => void; onDismiss: () => void }) {
  const { t, lang } = useI18n()
  const rule = ai?.rule || PLAYBOOK_RULE[p.issue as IssueKey][lang]
  const examples = [...new Set(p.evidence.map((e) => e.question).filter(Boolean))].slice(0, 4)
  return (
    <div className="rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
      <p className="text-[11.5px] font-medium tracking-wide text-ink-3 uppercase">{t('ln.pattern')}</p>
      <p className="mt-0.5 text-[15px] font-semibold text-ink">{ai?.title || t(`issue.${p.issue}` as MessageKey)}</p>
      <p className="mt-1 text-[13px] text-ink-2">{t('ln.evidence', { n: p.answers, c: p.contexts, i: p.interviews })}</p>
      {examples.length > 0 && <Bullets items={examples.map((q) => `“${q}”`)} className="mt-1.5 text-[12.5px] text-ink-2" />}
      {ai?.suggestion && <p className="mt-2 text-[13px] text-ink">{ai.suggestion}</p>}
      <div className="mt-3 rounded-xl bg-[#f5f5f7] p-3">
        <p className="text-[12px] font-medium text-ink-3">{t('ln.proposal')}</p>
        <p className="mt-0.5 text-[14px] text-ink">“{rule}”</p>
        <p className="mt-0.5 text-[12px] text-ink-3">{t('ln.reason', { n: p.answers, c: p.contexts })}</p>
        <div className="mt-2 flex gap-4">
          <LinkButton onClick={onAccept}>{t('ln.add')}</LinkButton>
          <button type="button" onClick={onDismiss} className="text-[12.5px] font-medium text-ink-3 hover:text-ink">
            {t('facts.notNow')}
          </button>
        </div>
      </div>
    </div>
  )
}
