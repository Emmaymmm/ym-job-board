import { useState } from 'react'
import { useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { useInterviews } from '../../interview/context'
import { formatRelativeDate, cn } from '../../lib/format'
import { isoDate } from '../../lib/events'
import { attemptsFor } from '../../lib/practice'
import { guessCategory, isReal, KNOWN_CATEGORIES, questionCompanies, type InterviewQuestion } from '../../lib/questions'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Segmented } from '../ui/Segmented'
import { Chip, Empty, LinkButton } from './ui'
import type { WorkspaceCtx } from './types'
import { VersionEditor } from './VersionEditor'

type Filter = 'all' | 'real' | 'predicted' | 'practice' | 'confirmed'

/** Reusable Question Bank. In a workspace it shows that interview's questions; on the Interviews page, all of them. */
export function QuestionBank({ scope, onPractice }: { scope: WorkspaceCtx | null; onPractice?: (q: InterviewQuestion) => void }) {
  const { t, lang } = useI18n()
  const api = useInterviews()
  const [filter, setFilter] = useState<Filter>('all')
  const [text, setText] = useState('')
  const [category, setCategory] = useState('')
  const [open, setOpen] = useState('')
  const base = scope ? scope.questions : api.questions
  const needsPractice = (q: InterviewQuestion) => {
    const last = attemptsFor(api.practice, q.id).at(-1)
    return !last || !!last.feedback?.issues.length
  }
  const shown = base
    .filter((q) =>
      filter === 'real' ? isReal(q) : filter === 'predicted' ? q.source === 'ai_predicted' && !isReal(q) : filter === 'practice' ? needsPractice(q) : filter === 'confirmed' ? q.answerState === 'confirmed' || q.answerState === 'locked' : true,
    )
    .sort((a, b) => b.askedCount - a.askedCount || b.updatedAt - a.updatedAt)

  const add = () => {
    if (!text.trim()) return
    api.addQuestion({
      text: text.trim(),
      source: 'manual',
      category: category || guessCategory(text),
      company: scope?.iv.company,
      role: scope?.iv.role,
      applicationId: scope?.iv.applicationId,
      interviewId: scope?.iv.id,
      lang,
    })
    setText('')
    setCategory('')
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <Segmented<Filter>
          label={t('qb.filter')}
          size="sm"
          value={filter}
          onChange={setFilter}
          options={(['all', 'real', 'predicted', 'practice', 'confirmed'] as const).map((f) => ({ value: f, label: t(`qb.f.${f}` as MessageKey) }))}
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
          placeholder={t('qb.addPh')}
          className="h-9 min-w-0 flex-1 basis-56 rounded-xl bg-white px-3 text-[13.5px] text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.06)] placeholder:text-ink-3/70 focus:outline-none"
        />
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label={t('qb.category')} className="h-9 rounded-xl bg-white px-2 text-[13px] text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.06)] focus:outline-none">
          <option value="">{t('qb.autoCategory')}</option>
          {KNOWN_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {t(`qc.${c}` as MessageKey)}
            </option>
          ))}
        </select>
        <Button className="h-9 px-3" disabled={!text.trim()} onClick={add}>
          {t('gp.add')}
        </Button>
      </div>

      {shown.length === 0 ? (
        <Empty>{t(base.length ? 'qb.noneFiltered' : 'qb.empty')}</Empty>
      ) : (
        <div className="overflow-hidden rounded-2xl bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
          {shown.map((q) => (
            <Row key={q.id} q={q} open={open === q.id} onToggle={() => setOpen(open === q.id ? '' : q.id)} scope={scope} onPractice={onPractice} />
          ))}
        </div>
      )}
    </div>
  )
}

function Row({ q, open, onToggle, scope, onPractice }: { q: InterviewQuestion; open: boolean; onToggle: () => void; scope: WorkspaceCtx | null; onPractice?: (q: InterviewQuestion) => void }) {
  const { t, locale } = useI18n()
  const api = useInterviews()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const stories = api.stories.filter((s) => q.linkedStoryIds.includes(s.id))
  const companies = questionCompanies(q)
  const patch = (p: Partial<InterviewQuestion>) => api.setQuestions((list) => list.map((x) => (x.id === q.id ? { ...x, ...p, updatedAt: Date.now() } : x)))
  const attempts = attemptsFor(api.practice, q.id)

  return (
    <div className="border-b border-black/[0.05] last:border-0">
      <button type="button" onClick={onToggle} className="flex w-full min-w-0 items-start gap-3 px-4 py-3 text-left hover:bg-black/[0.015]">
        <div className="min-w-0 flex-1">
          <p className="text-[14px] break-words text-ink">{q.displayQuestion}</p>
          <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-ink-3">
            <span>{t(`qc.${q.category}` as MessageKey) || q.category}</span>
            <span>{isReal(q) ? t('qb.asked', { n: q.askedCount }) : t(`qs.${q.source}` as MessageKey)}</span>
            {companies.length > 0 && <span className="break-words">{companies.join(', ')}</span>}
            {stories.length > 0 && <span>{t('qb.stories', { n: stories.length })}</span>}
            <span>{t(`qa.${q.answerState}` as MessageKey)}</span>
            <span>{q.lastPracticedAt ? t('qb.practiced', { when: formatRelativeDate(isoDate(new Date(q.lastPracticedAt)), t, locale) }) : t('qb.notPracticed')}</span>
          </p>
        </div>
        <Icon name="chevronRight" className={cn('mt-1 size-4 shrink-0 text-ink-3 transition-transform', open && 'rotate-90')} />
      </button>
      {open && (
        <div className="flex flex-col gap-3 px-4 pb-4">
          {q.phrasings.length > 0 && (
            <div>
              <p className="text-[12px] font-medium text-ink-3">{t('qb.phrasings')}</p>
              <ul className="mt-1 flex flex-col gap-1 text-[13px] text-ink-2">
                {q.phrasings.map((p, i) => (
                  <li key={i} className="break-words">
                    “{p.text}”{' '}
                    <span className="text-ink-3">
                      — {[p.company, p.real ? t('qb.real') : t('qb.suggested')].filter(Boolean).join(' · ')}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <p className="mb-1 text-[12px] font-medium text-ink-3">{t('qb.answer')}</p>
            <VersionEditor
              text={q.currentAnswer}
              state={q.answerState === 'none' ? 'draft' : q.answerState}
              suggestion={null}
              placeholder={t('qb.answerPh')}
              onText={(text) => patch({ currentAnswer: text, answerState: q.answerState === 'none' ? 'draft' : q.answerState })}
              onState={(s) => patch({ answerState: s === 'needs_review' ? 'draft' : s, ...(s === 'locked' || s === 'confirmed' ? { bestAnswer: q.currentAnswer } : {}) })}
              onAccept={() => {}}
              onReject={() => {}}
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[12px] text-ink-3">{t('qb.linked')}:</span>
            {api.stories.map((s) => (
              <Chip
                key={s.id}
                active={q.linkedStoryIds.includes(s.id)}
                onClick={() => patch({ linkedStoryIds: q.linkedStoryIds.includes(s.id) ? q.linkedStoryIds.filter((x) => x !== s.id) : [...q.linkedStoryIds, s.id] })}
              >
                {s.title}
              </Chip>
            ))}
            {!api.stories.length && <span className="text-[12px] text-ink-3">{t('qb.noStories')}</span>}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {scope && <LinkButton onClick={() => scope.goto('practice', q.id)}>{t('qb.practice', { n: attempts.length })}</LinkButton>}
            {!scope && onPractice && (q.interviewId || q.phrasings.some((p) => p.interviewId)) && <LinkButton onClick={() => onPractice(q)}>{t('qb.practice', { n: attempts.length })}</LinkButton>}
            <button
              type="button"
              onClick={() => {
                if (!confirmDelete) return setConfirmDelete(true)
                api.setQuestions((list) => list.filter((x) => x.id !== q.id))
              }}
              className="text-[12.5px] font-medium text-[#d70015]"
            >
              {confirmDelete ? t('qb.deleteConfirm') : t('qb.delete')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
