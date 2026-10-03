import { useState } from 'react'
import { useCareer } from '../../career/context'
import { errorText, useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { FACT_CATEGORIES, newFact, type CareerFact, type FactCategory } from '../../lib/careerFacts'
import { Button, Spinner } from '../ui/Button'
import { Group } from '../ui/Sheet'
import { ProposalActions } from '../resume/ResumeEditor'

type Draft = { category: FactCategory; subject: string; text: string }

/** Career Facts: the shared, language-neutral source of truth. */
export function FactsPanel({ profileMarkdown }: { profileMarkdown: string }) {
  const { t } = useI18n()
  const { facts, proposals, addFacts, updateFact, deleteFact, confirmProposal, dismissProposal, agent, mode } = useCareer()
  const [extracting, setExtracting] = useState(false)
  const [error, setError] = useState('')
  const [review, setReview] = useState<Array<Draft & { keep: boolean }> | null>(null)
  const [adding, setAdding] = useState<Draft>({ category: 'experience', subject: '', text: '' })
  const [editing, setEditing] = useState<string | null>(null)
  const [editText, setEditText] = useState('')

  const extract = async () => {
    setExtracting(true)
    setError('')
    try {
      const r = await agent.extractFacts({ profile: profileMarkdown })
      const known = new Set(facts.map((f) => f.text.trim()))
      setReview(r.facts.filter((f) => f.text.trim() && !known.has(f.text.trim())).map((f) => ({ ...f, keep: true })))
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setExtracting(false)
    }
  }

  const grouped = FACT_CATEGORIES.map((c) => [c, facts.filter((f) => f.category === c)] as const).filter(([, list]) => list.length)
  const select = 'rounded-lg bg-black/[0.05] px-2 py-1.5 text-[13px] text-ink focus:outline-none'

  return (
    <div className="flex flex-col gap-7">
      <div className="flex flex-wrap items-end gap-3">
        <p className="max-w-2xl flex-1 text-[14px] leading-relaxed text-ink-2">{t('facts.intro')}</p>
        <Button icon="sparkles" loading={extracting} onClick={() => void extract()}>
          {t('facts.extract')}
        </Button>
      </div>
      {extracting && (
        <p className="flex items-center gap-2 text-[13px] text-ink-2">
          <Spinner className="text-ink-3" />
          {t('facts.extracting')}
        </p>
      )}
      {error && <p className="text-[13px] text-[#a2524b]">{error}</p>}

      {review && (
        <Group title={t('facts.extractReview', { n: review.length })} footer={mode === 'demo' ? t('facts.extractDemo') : undefined}>
          {review.map((f, i) => (
            <label key={i} className="flex cursor-pointer items-start gap-3 border-b border-black/[0.05] px-4 py-2.5 last:border-0">
              <input type="checkbox" checked={f.keep} onChange={(e) => setReview((r) => r && r.map((x, j) => (j === i ? { ...x, keep: e.target.checked } : x)))} className="mt-1 accent-[#1d1d1f]" />
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] text-ink">{f.text}</span>
                <span className="block text-[11.5px] text-ink-3">
                  {t(`cat.${f.category}` as MessageKey)}
                  {f.subject && ` · ${f.subject}`}
                </span>
              </span>
            </label>
          ))}
          <div className="flex gap-2 px-4 py-3">
            <Button
              variant="primary"
              disabled={!review.some((f) => f.keep)}
              onClick={() => {
                // Bulk extraction is the baseline: it never raises résumé update alerts.
                addFacts(review.filter((f) => f.keep).map((f) => newFact({ category: f.category, subject: f.subject, text: f.text, origin: 'profile_extract' })))
                setReview(null)
              }}
            >
              {t('facts.addSelected', { n: review.filter((f) => f.keep).length })}
            </Button>
            <Button variant="ghost" onClick={() => setReview(null)}>
              {t('modal.cancel')}
            </Button>
          </div>
        </Group>
      )}

      {proposals.length > 0 && (
        <Group title={t('facts.proposals')} footer={t('facts.proposalHint')}>
          {proposals.map((p) => (
            <div key={p.id} className="border-b border-black/[0.05] px-4 py-3 last:border-0">
              <p className="text-[13.5px] text-ink">{p.text}</p>
              {p.context && <p className="text-[11.5px] text-ink-3">{t('facts.from', { context: p.context })}</p>}
              <ProposalActions text={p.text} onConfirm={(text) => confirmProposal(p.id, text === p.text ? undefined : { text })} onDismiss={() => dismissProposal(p.id)} />
            </div>
          ))}
        </Group>
      )}

      <Group title={t('facts.add')}>
        <div className="flex flex-col gap-2 p-3 sm:flex-row sm:items-start">
          <select value={adding.category} onChange={(e) => setAdding((a) => ({ ...a, category: e.target.value as FactCategory }))} className={select} aria-label={t('facts.category')}>
            {FACT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {t(`cat.${c}` as MessageKey)}
              </option>
            ))}
          </select>
          <input value={adding.subject} onChange={(e) => setAdding((a) => ({ ...a, subject: e.target.value }))} placeholder={t('facts.subject')} className="rounded-lg bg-black/[0.05] px-2.5 py-1.5 text-[13px] text-ink focus:bg-white focus:outline-none sm:w-48" />
          <textarea rows={2} value={adding.text} onChange={(e) => setAdding((a) => ({ ...a, text: e.target.value }))} placeholder={t('facts.textPh')} className="min-w-0 flex-1 resize-y rounded-lg bg-black/[0.05] px-2.5 py-1.5 text-[13px] text-ink focus:bg-white focus:outline-none" />
          <Button
            variant="primary"
            disabled={!adding.text.trim()}
            onClick={() => {
              addFacts([newFact({ ...adding, origin: 'manual' })])
              setAdding((a) => ({ ...a, text: '' }))
            }}
          >
            {t('sources.add')}
          </Button>
        </div>
      </Group>

      {facts.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-black/[0.1] px-4 py-8 text-center text-[13px] text-ink-3">{t('facts.empty')}</p>
      ) : (
        <>
          <p className="-mb-4 px-1 text-[12px] text-ink-3">{t('facts.editHint')}</p>
          {grouped.map(([cat, list]) => (
            <Group key={cat} title={`${t(`cat.${cat}` as MessageKey)} · ${list.length}`}>
              {list.map((f: CareerFact) => (
                <div key={f.id} className="group border-b border-black/[0.05] px-4 py-2.5 last:border-0">
                  {editing === f.id ? (
                    <div>
                      <textarea autoFocus rows={2} value={editText} onChange={(e) => setEditText(e.target.value)} className="block w-full resize-y rounded-lg bg-[#f5f5f7] px-2.5 py-1.5 text-[13.5px] text-ink focus:bg-white focus:outline-none" />
                      <div className="mt-1.5 flex gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            updateFact(f.id, { text: editText.trim() })
                            setEditing(null)
                          }}
                          className="text-[12.5px] font-medium text-[#0071e3]"
                        >
                          {t('facts.save')}
                        </button>
                        <button type="button" onClick={() => setEditing(null)} className="text-[12.5px] text-ink-3">
                          {t('modal.cancel')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start gap-3">
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13.5px] text-ink">{f.text}</span>
                        {f.subject && <span className="block text-[11.5px] text-ink-3">{f.subject}</span>}
                      </span>
                      <span className="flex gap-3 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(f.id)
                            setEditText(f.text)
                          }}
                          className="text-[12px] font-medium text-ink-3 hover:text-ink"
                        >
                          {t('facts.edit')}
                        </button>
                        <button type="button" onClick={() => deleteFact(f.id)} className="text-[12px] font-medium text-ink-3 hover:text-[#d70015]">
                          {t('facts.delete')}
                        </button>
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </Group>
          ))}
        </>
      )}
    </div>
  )
}
