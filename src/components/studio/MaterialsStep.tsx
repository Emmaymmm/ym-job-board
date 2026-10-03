import { useState } from 'react'
import { useCareer } from '../../career/context'
import { errorText, useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { copyText } from '../../lib/api'
import { ANSWER_QUESTIONS, answerFor, type AnswerKey } from '../../lib/answers'
import { cn } from '../../lib/format'
import { MARKETS } from '../../lib/markets'
import { styleProposal, type PlaybookId } from '../../lib/playbooks'
import { sectionsToText, type ResumeLang } from '../../lib/resumes'
import { MATERIALS_BY_SOURCE, type ApplicationMaterial, type MaterialType } from '../../lib/studio'
import { Button, Spinner } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Segmented } from '../ui/Segmented'
import { Group } from '../ui/Sheet'
import type { StudioCtx } from './types'

const PLAYBOOK_FOR: Partial<Record<MaterialType, PlaybookId>> = {
  boss_greeting: 'boss',
  boss_followup: 'boss',
  linkedin_recruiter: 'linkedin',
  linkedin_connection: 'linkedin',
  xiaohongshu_dm: 'xiaohongshu',
  short_intro: 'xiaohongshu',
}
const PLAYBOOK_NAME: Record<PlaybookId, string> = { boss: 'BOSS', linkedin: 'LinkedIn', xiaohongshu: '小红书' }

export function MaterialsStep({ ctx }: { ctx: StudioCtx }) {
  const { t, lang } = useI18n()
  const { answers, playbooks, setPlaybooks, styleEdits, addStyleEdit, mode } = useCareer()
  const { studio, setStudio, source, market, language } = ctx
  const [dismissedStyle, setDismissedStyle] = useState(false)
  const available = MATERIALS_BY_SOURCE[source]
  const materials = studio.materials
  const defaultLang: ResumeLang = language || (market === 'cn' ? 'zh' : 'en')

  const add = (type: MaterialType) => {
    const now = Date.now()
    const m: ApplicationMaterial = { id: crypto.randomUUID(), type, language: type.startsWith('boss') ? 'zh' : defaultLang, content: '', status: 'draft', rationale: '', question: '', engine: 'manual', editCount: 0, createdAt: now, updatedAt: now }
    setStudio((s) => ({ ...s, materials: [...s.materials, m] }))
  }
  const update = (id: string, patch: Partial<ApplicationMaterial>) => setStudio((s) => ({ ...s, materials: s.materials.map((m) => (m.id === id ? { ...m, ...patch, updatedAt: Date.now() } : m)) }))

  const proposal = !dismissedStyle ? styleProposal(styleEdits, 'boss') : null
  const showProposal = proposal && !playbooks.boss.includes(proposal.rule)
  const factual = ANSWER_QUESTIONS.filter((q) => q.kind === 'factual')

  return (
    <div className="flex flex-col gap-5">
      <p className="flex items-center gap-2 text-[12.5px] text-ink-3">
        <Icon name="warning" className="size-3.5" />
        {t('st.mat.manual')}
      </p>

      {showProposal && proposal && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-[0_0_0_1px_rgba(0,0,0,0.08)]">
          <span className="min-w-0 flex-1 text-[13px] text-ink">{t('st.mat.style', { n: proposal.count, rule: proposal.rule })}</span>
          <button type="button" onClick={() => setPlaybooks((p) => ({ ...p, boss: [...p.boss, proposal.rule] }))} className="text-[12.5px] font-medium text-[#0071e3]">
            {t('d.st.accept')}
          </button>
          <button type="button" onClick={() => setDismissedStyle(true)} className="text-[12.5px] font-medium text-ink-3 hover:text-ink">
            {t('d.plan.dismiss')}
          </button>
        </div>
      )}

      <div>
        <p className="mb-2 text-[12px] font-medium tracking-wide text-ink-3 uppercase">{t('st.mat.add')}</p>
        <div className="flex flex-wrap gap-1.5">
          {available.map((type) => (
            <button
              key={type}
              type="button"
              disabled={type !== 'screening_answer' && materials.some((m) => m.type === type)}
              onClick={() => add(type)}
              className="inline-flex h-8 items-center gap-1 rounded-full bg-white px-3 text-[12.5px] font-medium text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.08)] transition-colors hover:bg-[#fafafa] disabled:opacity-40"
            >
              <Icon name="plus" className="size-3" />
              {t(`mt.${type}` as MessageKey)}
            </button>
          ))}
        </div>
      </div>

      {materials.length === 0 && <p className="rounded-2xl border border-dashed border-black/[0.1] px-4 py-6 text-center text-[13px] text-ink-3">{t('st.mat.none')}</p>}

      {materials.map((m) => (
        <MaterialCard
          key={m.id}
          ctx={ctx}
          m={m}
          update={(p) => update(m.id, p)}
          remove={() => setStudio((s) => ({ ...s, materials: s.materials.filter((x) => x.id !== m.id) }))}
          onAccepted={(before) => {
            if (m.type === 'boss_greeting' && before && before !== m.content) addStyleEdit({ playbook: 'boss', before: before.length, after: m.content.length, at: Date.now() })
            setStudio((s) => ({ ...s, checklist: { ...s.checklist, [m.type === 'screening_answer' ? 'answers_reviewed' : 'message_prepared']: true } }))
          }}
          demo={mode === 'demo'}
        />
      ))}

      {(available.includes('screening_answer') || materials.some((m) => m.type === 'screening_answer')) && (
        <Group title={t('st.mat.saved')} footer={t('st.mat.savedHint', { market: MARKETS[market].label[lang] })}>
          {factual.map((q) => {
            const a = answerFor(answers, q.key, market)
            return (
              <div key={q.key} className="flex items-start gap-3 border-b border-black/[0.05] px-4 py-2.5 last:border-0">
                <span className="w-36 shrink-0 text-[13px] text-ink-2">{q.label[lang]}</span>
                <span className={cn('min-w-0 flex-1 text-[13px]', a ? 'text-ink' : 'text-ink-3')}>{a || t('st.mat.noSaved')}</span>
                {a && <CopyButton text={a} />}
              </div>
            )
          })}
        </Group>
      )}
    </div>
  )
}

function CopyButton({ text }: { text: string }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      onClick={async () => {
        if (await copyText(text)) {
          setCopied(true)
          setTimeout(() => setCopied(false), 1200)
        }
      }}
      className="text-[12px] font-medium text-ink-3 hover:text-ink"
    >
      {copied ? t('fit.copied') : t('st.mat.copy')}
    </button>
  )
}

function MaterialCard({ ctx, m, update, remove, onAccepted, demo }: { ctx: StudioCtx; m: ApplicationMaterial; update: (p: Partial<ApplicationMaterial>) => void; remove: () => void; onAccepted: (generatedBefore: string) => void; demo: boolean }) {
  const { t, lang } = useI18n()
  const { agent, playbooks, answers, mode } = useCareer()
  const { job, jd, market, factLines, profileNotes, tailored, base } = ctx
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [generated, setGenerated] = useState('')
  const [answerKey, setAnswerKey] = useState<AnswerKey | ''>('')
  const playbook = PLAYBOOK_FOR[m.type]
  const resume = tailored ?? base

  const generate = async () => {
    setBusy(true)
    setError('')
    try {
      const q = ANSWER_QUESTIONS.find((x) => x.key === answerKey)
      const r = await agent.material({
        language: lang,
        profileNotes,
        facts: factLines.slice(0, 15),
        type: m.type,
        materialLanguage: m.language,
        question: m.question || (q ? q.label[m.language] : ''),
        playbook: playbook ? playbooks[playbook] : [],
        savedAnswer: answerKey ? answerFor(answers, answerKey, market) : '',
        job: { title: job.role, company: job.company, market, jd },
        resumeText: resume ? sectionsToText(resume.sections, resume.language).slice(0, 6000) : '',
      })
      setGenerated(r.content)
      update({ content: r.content, rationale: r.rationale, status: 'draft', engine: mode === 'claude' ? 'ai' : 'demo' })
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.05)]">
      <div className="flex flex-wrap items-center gap-3">
        <h4 className="text-[14.5px] font-semibold text-ink">{t(`mt.${m.type}` as MessageKey)}</h4>
        <span className={cn('text-[11.5px] font-medium', m.status === 'confirmed' ? 'text-ink-2' : 'text-ink-3')}>
          {m.status === 'confirmed' && <Icon name="check" className="mr-0.5 inline size-3" />}
          {t(m.status === 'confirmed' ? 'cs.confirmed' : 'cs.draft')}
          {m.engine === 'demo' && ` · ${t('st.mat.demo')}`}
        </span>
        <span className="ml-auto">
          <Segmented<ResumeLang>
            label={t('st.lang')}
            size="sm"
            value={m.language}
            onChange={(language) => update({ language })}
            options={[
              { value: 'en', label: 'EN' },
              { value: 'zh', label: '中文' },
            ]}
          />
        </span>
      </div>
      {playbook && <p className="mt-1 text-[11.5px] text-ink-3">{t('st.mat.playbook', { name: PLAYBOOK_NAME[playbook] })}</p>}

      {m.type === 'screening_answer' && (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <select
            aria-label={t('st.mat.question')}
            value={answerKey}
            onChange={(e) => {
              const key = e.target.value as AnswerKey | ''
              setAnswerKey(key)
              const q = ANSWER_QUESTIONS.find((x) => x.key === key)
              if (q) update({ question: q.label[m.language], ...(q.kind === 'factual' && !m.content ? { content: answerFor(answers, q.key, market) } : {}) })
            }}
            className="rounded-lg bg-black/[0.05] px-2.5 py-1.5 text-[13px] text-ink focus:outline-none"
          >
            <option value="">{t('st.mat.question')}…</option>
            {ANSWER_QUESTIONS.map((q) => (
              <option key={q.key} value={q.key}>
                {q.label[lang]}
              </option>
            ))}
          </select>
          <input value={m.question} onChange={(e) => update({ question: e.target.value })} placeholder={t('st.mat.questionPh')} className="min-w-0 flex-1 rounded-lg bg-black/[0.05] px-2.5 py-1.5 text-[13px] text-ink focus:bg-white focus:outline-none" />
        </div>
      )}

      <textarea
        rows={m.type === 'cover_letter' ? 10 : 5}
        value={m.content}
        onChange={(e) => update({ content: e.target.value, editCount: m.editCount + 1, status: m.status === 'confirmed' ? 'draft' : m.status })}
        placeholder={t('st.mat.write')}
        className="mt-3 block w-full resize-y rounded-xl bg-[#f5f5f7] px-3 py-2.5 text-[13.5px] leading-relaxed text-ink placeholder:text-ink-3/70 focus:bg-white focus:shadow-[0_0_0_3px_rgba(0,113,227,0.18)] focus:outline-none"
      />
      {m.rationale && (
        <p className="mt-2 text-[12px] leading-relaxed text-ink-3">
          <span className="font-medium">{t('st.mat.why')}: </span>
          {m.rationale}
        </p>
      )}
      {error && <p className="mt-2 text-[12.5px] text-[#a2524b]">{error}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button icon="sparkles" className="h-8 px-3" loading={busy} onClick={() => void generate()}>
          {m.content ? t('re.regenerate') : t('st.mat.generate')}
        </Button>
        <Button
          variant="primary"
          className="h-8 px-3"
          disabled={!m.content.trim() || m.status === 'confirmed'}
          onClick={() => {
            update({ status: 'confirmed' })
            onAccepted(generated)
          }}
        >
          {t('re.accept')}
        </Button>
        {m.content && <CopyButton text={m.content} />}
        <button type="button" onClick={remove} className="ml-auto text-[12px] text-ink-3 hover:text-[#d70015]">
          {t('st.mat.remove')}
        </button>
        {busy && <Spinner className="size-3 text-ink-3" />}
      </div>
      {demo && !m.content && <p className="mt-2 text-[11.5px] text-ink-3">{t('st.mat.demo')}</p>}
    </div>
  )
}
