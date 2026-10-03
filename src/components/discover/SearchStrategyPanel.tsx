import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { cn } from '../../lib/format'
import { MARKETS, type Market } from '../../lib/markets'
import { addUnique, BUCKETS, upsertTerm, type Bucket, type KeywordProposal, type MarketStrategy } from '../../lib/strategy'
import { Icon } from '../ui/Icon'

export interface LearningProposal {
  key: string
  text: string
  reason: string
  count: number
}

interface SearchStrategyPanelProps {
  market: Market
  strategy: MarketStrategy
  onChange: (fn: (s: MarketStrategy) => MarketStrategy) => void
  preferredSources: string[]
  onManageSources: () => void
  learning: LearningProposal[]
  onAcceptLearning: (p: LearningProposal) => void
  onDismissLearning: (p: LearningProposal) => void
}

const BUCKET_LABEL: Record<Bucket, MessageKey> = { active: 'd.st.active', exploring: 'd.st.exploring', avoid: 'd.st.avoid' }

/** One keyword with a small menu: move between buckets, edit, remove. */
function KeywordChip({ text, bucket, onMove, onEdit, onRemove }: { text: string; bucket?: Bucket; onMove?: (b: Bucket) => void; onEdit: (v: string) => void; onRemove: () => void }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(text)
  const ref = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  if (editing) {
    return (
      <input
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => {
          setEditing(false)
          if (value.trim() && value.trim() !== text) onEdit(value.trim())
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            setValue(text)
            setEditing(false)
          }
        }}
        className="h-7 w-36 rounded-full bg-white px-3 text-[12.5px] text-ink shadow-[0_0_0_2px_rgba(0,113,227,0.25)] focus:outline-none"
      />
    )
  }

  const item = 'block w-full rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-ink hover:bg-black/[0.05]'
  return (
    <span ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'inline-flex h-7 items-center rounded-full px-3 text-[12.5px] transition-colors',
          bucket === 'avoid' ? 'bg-black/[0.04] text-ink-2 line-through decoration-ink-3/60' : 'bg-white text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.08)]',
          open && 'shadow-[0_0_0_1px_rgba(0,0,0,0.25)]',
        )}
      >
        {text}
      </button>
      {open && (
        <span role="menu" className="animate-pop absolute top-full left-0 z-20 mt-1 block w-44 rounded-xl border border-black/5 bg-white/95 p-1 shadow-xl shadow-black/10 backdrop-blur-xl">
          {onMove &&
            BUCKETS.filter((b) => b !== bucket).map((b) => (
              <button key={b} type="button" role="menuitem" className={item} onClick={() => (setOpen(false), onMove(b))}>
                {t('d.st.moveTo', { bucket: t(BUCKET_LABEL[b]) })}
              </button>
            ))}
          <button type="button" role="menuitem" className={item} onClick={() => (setOpen(false), setEditing(true))}>
            {t('d.st.edit')}
          </button>
          <button type="button" role="menuitem" className={cn(item, 'text-[#d70015]')} onClick={() => (setOpen(false), onRemove())}>
            {t('d.st.remove')}
          </button>
        </span>
      )}
    </span>
  )
}

function AddChip({ onAdd }: { onAdd: (v: string) => void }) {
  const { t } = useI18n()
  const [value, setValue] = useState('')
  return (
    <input
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && value.trim()) {
          e.preventDefault()
          // Comma-separated input adds several at once.
          value.split(/[,，、]/).forEach((v) => v.trim() && onAdd(v.trim()))
          setValue('')
        }
      }}
      placeholder={t('d.st.addPh')}
      className="h-7 w-24 rounded-full bg-transparent px-3 text-[12.5px] text-ink shadow-[inset_0_0_0_1px_rgba(0,0,0,0.08)] transition-all placeholder:text-ink-3 focus:w-40 focus:bg-white focus:outline-none"
    />
  )
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-b border-black/[0.05] py-3 last:border-0 sm:flex-row sm:items-start">
      <span className="w-36 shrink-0 pt-1 text-[12.5px] font-medium text-ink-3">{label}</span>
      <div className="flex flex-1 flex-wrap items-center gap-1.5">{children}</div>
    </div>
  )
}

/** Visible, editable search strategy for one market, plus keyword and learning proposals. */
export function SearchStrategyPanel(props: SearchStrategyPanelProps) {
  const { market, strategy, onChange, preferredSources, onManageSources, learning, onAcceptLearning, onDismissLearning } = props
  const { t, lang } = useI18n()

  const list = (key: 'targetRoles' | 'locations') => (
    <>
      {strategy[key].map((v, i) => (
        <KeywordChip
          key={`${v}-${i}`}
          text={v}
          onEdit={(nv) => onChange((s) => ({ ...s, [key]: s[key].map((x, j) => (j === i ? nv : x)) }))}
          onRemove={() => onChange((s) => ({ ...s, [key]: s[key].filter((_, j) => j !== i) }))}
        />
      ))}
      <AddChip onAdd={(v) => onChange((s) => ({ ...s, [key]: addUnique(s[key], [v]) }))} />
    </>
  )

  const resolve = (p: KeywordProposal, bucket: Bucket | null) =>
    onChange((s) => (bucket ? upsertTerm(s, p.text, bucket) : { ...s, proposals: s.proposals.filter((x) => x.id !== p.id) }))

  return (
    <div>
      <p className="text-[13px] leading-relaxed text-ink-3">{t('d.st.intro', { market: MARKETS[market].label[lang] })}</p>
      <div className="mt-3 rounded-2xl bg-white px-4 shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
        <Line label={t('d.st.targetRoles')}>{list('targetRoles')}</Line>
        {BUCKETS.map((b) => (
          <Line key={b} label={t(BUCKET_LABEL[b])}>
            {strategy.terms
              .filter((x) => x.bucket === b)
              .map((term) => (
                <KeywordChip
                  key={term.id}
                  text={term.text}
                  bucket={b}
                  onMove={(nb) => onChange((s) => ({ ...s, terms: s.terms.map((x) => (x.id === term.id ? { ...x, bucket: nb } : x)) }))}
                  onEdit={(v) => onChange((s) => ({ ...s, terms: s.terms.map((x) => (x.id === term.id ? { ...x, text: v } : x)) }))}
                  onRemove={() => onChange((s) => ({ ...s, terms: s.terms.filter((x) => x.id !== term.id) }))}
                />
              ))}
            <AddChip onAdd={(v) => onChange((s) => upsertTerm(s, v, b))} />
          </Line>
        ))}
        <Line label={t('d.st.locations')}>{list('locations')}</Line>
        <Line label={t('d.st.sources')}>
          {preferredSources.map((s) => (
            <span key={s} className="inline-flex h-7 items-center rounded-full bg-black/[0.04] px-3 text-[12.5px] text-ink-2">
              {s}
            </span>
          ))}
          <button type="button" onClick={onManageSources} className="text-[12.5px] font-medium text-[#0071e3] hover:underline">
            {t('d.st.manage')}
          </button>
        </Line>
      </div>

      {(strategy.proposals.length > 0 || learning.length > 0) && (
        <div className="mt-4">
          <p className="mb-2 text-[12.5px] font-medium text-ink-3">{t('d.st.proposals')}</p>
          <div className="overflow-hidden rounded-2xl bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
            {learning.map((p) => (
              <div key={p.key} className="flex flex-wrap items-center gap-2 border-b border-black/[0.05] px-4 py-2.5 last:border-0">
                <Icon name="bell" className="size-3.5 shrink-0 text-ink-3" />
                <span className="min-w-0 flex-1 text-[13px] text-ink">
                  <span className="text-ink-3">{t('d.st.learning')} · </span>
                  {t('d.st.learningText', { n: p.count, reason: p.reason, text: p.text })}
                </span>
                <button type="button" onClick={() => onAcceptLearning(p)} className="text-[12.5px] font-medium text-[#0071e3]">
                  {t('d.st.accept')}
                </button>
                <button type="button" onClick={() => onDismissLearning(p)} className="text-[12.5px] font-medium text-ink-3 hover:text-ink">
                  {t('d.plan.dismiss')}
                </button>
              </div>
            ))}
            {strategy.proposals.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-black/[0.05] px-4 py-2.5 last:border-0">
                <span className="min-w-0 flex-1">
                  <span className="text-[13.5px] text-ink">{p.text}</span>
                  {p.reason && <span className="ml-2 text-[12px] text-ink-3">{p.reason}</span>}
                </span>
                {p.bucket === 'avoid' ? (
                  <button type="button" onClick={() => resolve(p, 'avoid')} className="text-[12.5px] font-medium text-[#0071e3]">
                    {t('d.st.addAvoid')}
                  </button>
                ) : (
                  <>
                    <button type="button" onClick={() => resolve(p, 'active')} className="text-[12.5px] font-medium text-[#0071e3]">
                      {t('d.st.addActive')}
                    </button>
                    <button type="button" onClick={() => resolve(p, 'exploring')} className="text-[12.5px] font-medium text-[#0071e3]">
                      {t('d.st.tryExploring')}
                    </button>
                  </>
                )}
                <button type="button" onClick={() => resolve(p, null)} className="text-[12.5px] font-medium text-ink-3 hover:text-ink">
                  {t('d.st.ignore')}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
