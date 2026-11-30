import { useRef, useState } from 'react'
import { useCareer } from '../../career/context'
import { errorText, useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { factLine, type CareerFact, type FactCategory } from '../../lib/careerFacts'
import { cn } from '../../lib/format'
import {
  addUnitForFact,
  DEFAULT_TITLES,
  mapUnit,
  newEntry,
  newFactsFor,
  newUnit,
  sectionOrder,
  type EntrySection,
  type ResumeEntry,
  type ResumeSections,
  type ResumeUnit,
  type ResumeVersion,
  type SectionKey,
} from '../../lib/resumes'
import { Spinner } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { FactPicker } from './FactPicker'
import { StateTag } from './StateTag'

export interface ResumeEditorProps {
  resume: ResumeVersion
  onChange: (fn: (r: ResumeVersion) => ResumeVersion) => void
  /** Target job, used as context for Optimize. */
  job?: { title: string; jd: string } | null
  /** Shown on fact proposals, e.g. "ByteDance — AI Product". */
  context: string
  /** Tailored copies: copy a bullet back to the base résumé (asks first). */
  onApplyToBase?: (unit: ResumeUnit) => void
}

/** Editable résumé. AI only ever proposes; replacing text always takes a click. */
export function ResumeEditor({ resume, onChange, job = null, context, onApplyToBase }: ResumeEditorProps) {
  const { t } = useI18n()
  const { facts } = useCareer()
  const s = resume.sections
  const setSections = (fn: (s: ResumeSections) => ResumeSections) => onChange((r) => ({ ...r, sections: fn(r.sections), updatedAt: Date.now() }))
  const langName = resume.language === 'zh' ? t('d.lang.zh') : t('d.lang.en')

  const unitProps = { resume, setSections, job, context, onApplyToBase }
  const titleProps = {
    titles: s.titles,
    defaults: DEFAULT_TITLES[resume.language],
    hint: t('re.titleHint'),
    onTitle: (key: SectionKey, value: string) => setSections((x) => ({ ...x, titles: { ...x.titles, [key]: value } })),
  }
  const newFacts = newFactsFor(resume, facts)

  const updateEntry = (key: EntrySection, id: string, patch: Partial<ResumeEntry>) =>
    setSections((x) => ({ ...x, [key]: x[key].map((e) => (e.id === id ? { ...e, ...patch } : e)) }))
  const moveEntry = (key: EntrySection, i: number, dir: -1 | 1) =>
    setSections((x) => {
      const list = [...x[key]]
      const j = i + dir
      if (j < 0 || j >= list.length) return x
      ;[list[i], list[j]] = [list[j], list[i]]
      return { ...x, [key]: list }
    })

  const input = 'min-w-0 bg-transparent text-ink placeholder:text-ink-3/60 focus:outline-none'

  return (
    <div className="flex flex-col gap-6">
      {newFacts.length > 0 && <NewFactsBanner resume={resume} facts={newFacts} langName={langName} setSections={setSections} onIgnore={(id) => onChange((r) => ({ ...r, ignoredFactIds: [...r.ignoredFactIds, id] }))} />}

      <div className="flex gap-4 rounded-2xl bg-white px-4 py-3 shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
        <div className="min-w-0 flex-1">
          <input value={s.name} onChange={(e) => setSections((x) => ({ ...x, name: e.target.value }))} placeholder={t('re.name')} className={cn(input, 'w-full text-[20px] font-bold')} />
          <textarea
            value={s.contact}
            rows={Math.max(2, s.contact.split('\n').length)}
            onChange={(e) => setSections((x) => ({ ...x, contact: e.target.value }))}
            placeholder={t('re.contactPh')}
            aria-label={t('re.contact')}
            className={cn(input, 'mt-1 block w-full resize-none text-[13px] leading-relaxed text-ink-2')}
          />
        </div>
        <PhotoField photo={s.photo} classic={resume.template !== 'modern'} onChange={(photo) => setSections((x) => ({ ...x, photo }))} />
      </div>

      {sectionOrder(resume.template).map((key) =>
        key === 'summary' ? (
          <Section key={key} sectionKey={key} {...titleProps}>
            <UnitRow unit={s.summary} section="summary" {...unitProps} />
          </Section>
        ) : key === 'skills' ? (
          <Section key={key} sectionKey={key} {...titleProps}>
            {s.skills.map((u) => (
              <UnitRow key={u.id} unit={u} section="skills" {...unitProps} />
            ))}
            <button type="button" onClick={() => setSections((x) => ({ ...x, skills: [...x.skills, newUnit()] }))} className="py-2.5 text-[12.5px] font-medium text-[#0071e3]">
              + {t('re.addSkill')}
            </button>
          </Section>
        ) : (
        <Section key={key} sectionKey={key} {...titleProps}>
          {s[key].map((e, i) => (
            <div key={e.id} className="border-b border-black/[0.05] py-3 last:border-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <input value={e.heading} onChange={(ev) => updateEntry(key, e.id, { heading: ev.target.value })} placeholder={t(`re.heading.${key}` as MessageKey)} className={cn(input, 'min-w-32 flex-1 text-[14.5px] font-semibold')} />
                <input value={e.subheading} onChange={(ev) => updateEntry(key, e.id, { subheading: ev.target.value })} placeholder={t(`re.sub.${key}` as MessageKey)} className={cn(input, 'min-w-28 flex-1 text-[13.5px] text-ink-2')} />
                <input value={e.dates} onChange={(ev) => updateEntry(key, e.id, { dates: ev.target.value })} placeholder={t('re.dates')} className={cn(input, 'w-36 text-right text-[12.5px] text-ink-3')} />
                <span className="flex items-center">
                  <IconBtn icon="arrowUp" label={t('re.moveUp')} onClick={() => moveEntry(key, i, -1)} disabled={i === 0} />
                  <IconBtn icon="arrowDown" label={t('re.moveDown')} onClick={() => moveEntry(key, i, 1)} disabled={i === s[key].length - 1} />
                  <IconBtn
                    icon="trash"
                    label={t('re.removeEntry')}
                    disabled={e.units.some((u) => u.state === 'locked')}
                    onClick={() => setSections((x) => ({ ...x, [key]: x[key].filter((y) => y.id !== e.id) }))}
                  />
                </span>
              </div>
              <div className="mt-1.5 flex flex-col">
                {e.units.map((u) => (
                  <UnitRow key={u.id} unit={u} section={key} entryHeading={e.heading} bullet {...unitProps} />
                ))}
              </div>
              <button
                type="button"
                onClick={() => setSections((x) => ({ ...x, [key]: x[key].map((y) => (y.id === e.id ? { ...y, units: [...y.units, newUnit()] } : y)) }))}
                className="mt-1 ml-4 text-[12px] font-medium text-[#0071e3]"
              >
                + {t('re.addBullet')}
              </button>
            </div>
          ))}
          <button type="button" onClick={() => setSections((x) => ({ ...x, [key]: [...x[key], newEntry('', '', '', [newUnit()])] }))} className="py-2.5 text-[12.5px] font-medium text-[#0071e3]">
            + {t('re.addEntry')}
          </button>
        </Section>
        ),
      )}
    </div>
  )
}

/** A résumé section. Its title is the heading that gets printed, so it is edited in place. */
function Section({
  sectionKey,
  titles,
  defaults,
  hint,
  onTitle,
  children,
}: {
  sectionKey: SectionKey
  titles: Partial<Record<SectionKey, string>>
  defaults: Record<SectionKey, string>
  hint: string
  onTitle: (key: SectionKey, value: string) => void
  children: React.ReactNode
}) {
  return (
    <div>
      <input
        value={titles[sectionKey] ?? ''}
        placeholder={defaults[sectionKey]}
        title={hint}
        aria-label={hint}
        onChange={(e) => onTitle(sectionKey, e.target.value)}
        className="w-full bg-transparent px-4 pb-1.5 text-[12px] font-medium tracking-wide text-ink-3 uppercase placeholder:text-ink-3 focus:text-ink focus:outline-none"
      />
      <div className="rounded-2xl bg-white px-4 py-1 shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">{children}</div>
    </div>
  )
}

/** Head-shot for the Classic layout, cropped to 3:4 and stored small. */
function PhotoField({ photo, classic, onChange }: { photo: string; classic: boolean; onChange: (photo: string) => void }) {
  const { t } = useI18n()
  const file = useRef<HTMLInputElement>(null)
  const pick = async (f: File) => {
    const url = URL.createObjectURL(f)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      const W = 300
      const H = 400
      const scale = Math.max(W / img.naturalWidth, H / img.naturalHeight)
      const w = W / scale
      const h = H / scale
      const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H })
      // Centered horizontally, biased to the top so the face stays in frame.
      canvas.getContext('2d')?.drawImage(img, (img.naturalWidth - w) / 2, Math.max(0, (img.naturalHeight - h) * 0.2), w, h, 0, 0, W, H)
      onChange(canvas.toDataURL('image/jpeg', 0.88))
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  return (
    <div className="flex w-[74px] shrink-0 flex-col items-center gap-1" title={t('re.photoHint')}>
      <button
        type="button"
        onClick={() => file.current?.click()}
        aria-label={photo ? t('re.photoReplace') : t('re.photoAdd')}
        className={cn('grid h-[88px] w-[66px] place-items-center overflow-hidden rounded-md border border-dashed border-black/[0.15] text-[11px] text-ink-3', !classic && photo && 'opacity-50')}
      >
        {photo ? <img src={photo} alt="" className="size-full object-cover" /> : t('re.photo')}
      </button>
      {photo ? (
        <button type="button" onClick={() => onChange('')} className="text-[11px] text-ink-3 hover:text-[#d70015]">
          {t('re.photoRemove')}
        </button>
      ) : (
        <button type="button" onClick={() => file.current?.click()} className="text-[11px] font-medium text-[#0071e3]">
          {t('re.photoAdd')}
        </button>
      )}
      <input
        ref={file}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void pick(f)
        }}
      />
    </div>
  )
}

function IconBtn({ icon, label, onClick, disabled }: { icon: Parameters<typeof Icon>[0]['name']; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className="grid size-7 place-items-center rounded-full text-ink-3 transition-colors hover:bg-black/[0.05] hover:text-ink disabled:opacity-30">
      <Icon name={icon} className="size-3.5" />
    </button>
  )
}

interface UnitRowProps {
  unit: ResumeUnit
  section: string
  /** Company / project / school this bullet sits under. */
  entryHeading?: string
  bullet?: boolean
  resume: ResumeVersion
  setSections: (fn: (s: ResumeSections) => ResumeSections) => void
  job: { title: string; jd: string } | null
  context: string
  onApplyToBase?: (unit: ResumeUnit) => void
}

function UnitRow({ unit, section, entryHeading = '', bullet, resume, setSections, job, context, onApplyToBase }: UnitRowProps) {
  const { t } = useI18n()
  const { facts, agent, mode, propose, proposals, confirmProposal, dismissProposal } = useCareer()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(unit.text)
  const [busy, setBusy] = useState<'optimize' | 'fact' | null>(null)
  const [error, setError] = useState('')
  const [factNote, setFactNote] = useState('')
  const [picking, setPicking] = useState(false)
  const locked = unit.state === 'locked'
  const update = (fn: (u: ResumeUnit) => ResumeUnit) => setSections((s) => mapUnit(s, unit.id, (u) => ({ ...fn(u), updatedAt: Date.now() })))
  const linkedFacts = facts.filter((f) => unit.sourceFactIds.includes(f.id))
  const proposal = proposals.find((p) => p.unitRef?.unitId === unit.id)

  const startEdit = (text = unit.text) => {
    setDraft(text)
    setEditing(true)
  }

  const save = async () => {
    const text = draft.trim()
    const wasEmpty = !unit.text.trim()
    setEditing(false)
    // A user edit is a wording change. Reviewing a flagged unit by editing it resolves the flag.
    update((u) => ({ ...u, text, state: u.state === 'needs_review' ? 'confirmed' : u.state, factChangedAt: 0 }))
    // New content with no linked fact may contain new career information: ask, never assume.
    if (wasEmpty && text && !unit.sourceFactIds.length) {
      setBusy('fact')
      setFactNote('')
      try {
        const r = await agent.detectFact({ language: resume.language, statement: text, facts: facts.map(factLine) })
        const known = r.matchedFactIds.filter((id) => facts.some((f) => f.id === id))
        if (known.length && !r.isNewFact) {
          update((u) => ({ ...u, sourceFactIds: known }))
          setFactNote(t('st.factMatched'))
        } else if (r.isNewFact) {
          // Where the user wrote it says what kind of fact it is, when the check can't tell.
          const category = r.fact.category !== 'other' ? r.fact.category : SECTION_CATEGORY[section] ?? 'other'
          propose({ text: r.fact.text, category, subject: r.fact.subject || entryHeading, context, unitRef: { resumeId: resume.id, unitId: unit.id }, trackHint: resume.trackId })
        }
      } catch {
        // Fact checking is a convenience; a failure never blocks editing.
      } finally {
        setBusy(null)
      }
    }
  }

  const optimize = async () => {
    setBusy('optimize')
    setError('')
    try {
      const r = await agent.optimize({ language: resume.language, section, text: unit.text, facts: linkedFacts.map(factLine), job })
      update((u) => ({ ...u, suggestion: { text: r.text, reason: r.reasons.join(' '), requirement: '', source: 'optimize', engine: mode === 'claude' ? 'ai' : 'demo', createdAt: Date.now() } }))
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setBusy(null)
    }
  }

  const sug = unit.suggestion
  const link = 'text-[11.5px] font-medium text-ink-3 transition-colors hover:text-ink'

  return (
    <div className="group/unit border-b border-black/[0.04] py-2 last:border-0">
      <div className="flex gap-2">
        {bullet && <span className="mt-[9px] size-1 shrink-0 rounded-full bg-ink-3/60" />}
        <div className="min-w-0 flex-1">
          {editing ? (
            <div>
              <textarea
                autoFocus
                rows={Math.max(2, Math.ceil(draft.length / 70))}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void save()
                  if (e.key === 'Escape') setEditing(false)
                }}
                className="block w-full resize-y rounded-xl bg-[#f5f5f7] px-3 py-2 text-[13.5px] leading-relaxed text-ink focus:bg-white focus:shadow-[0_0_0_3px_rgba(0,113,227,0.18)] focus:outline-none"
              />
              <div className="mt-1.5 flex gap-3">
                <button type="button" onClick={() => void save()} className="text-[12.5px] font-medium text-[#0071e3]">
                  {t('re.save')}
                </button>
                <button type="button" onClick={() => setEditing(false)} className="text-[12.5px] text-ink-3 hover:text-ink">
                  {t('modal.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={locked}
              onClick={() => startEdit()}
              className={cn('block w-full text-left text-[13.5px] leading-relaxed', unit.text ? 'text-ink' : 'text-ink-3/70', !locked && 'cursor-text')}
            >
              {unit.text || t('re.emptyUnit')}
            </button>
          )}

          {!editing && (
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
              <StateTag state={unit.state} />
              {linkedFacts.length > 0 && <span className="text-[11px] text-ink-3">{t('re.factCount', { n: linkedFacts.length })}</span>}
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover/unit:opacity-100 sm:focus-within:opacity-100">
                {unit.text && (
                  <button type="button" onClick={() => void optimize()} disabled={!!busy} className={link}>
                    {t('re.optimize')}
                  </button>
                )}
                {(unit.state === 'draft' || unit.state === 'needs_review') && unit.text && (
                  <button type="button" onClick={() => update((u) => ({ ...u, state: 'confirmed', factChangedAt: 0 }))} className={link}>
                    {t('re.confirm')}
                  </button>
                )}
                {locked ? (
                  <button
                    type="button"
                    onClick={() => {
                      update((u) => ({ ...u, state: 'confirmed' }))
                      startEdit()
                    }}
                    className={link}
                  >
                    {t('re.unlockEdit')}
                  </button>
                ) : (
                  unit.text && (
                    <button type="button" onClick={() => update((u) => ({ ...u, state: 'locked', factChangedAt: 0 }))} className={link}>
                      {t('re.lock')}
                    </button>
                  )
                )}
                <button type="button" onClick={() => setPicking(true)} className={link}>
                  {t('re.linkFacts')}
                </button>
                {onApplyToBase && unit.originId && unit.text && (
                  <button type="button" onClick={() => onApplyToBase(unit)} className={link}>
                    {t('re.applyToBase')}
                  </button>
                )}
                {!locked && section !== 'summary' && (
                  <button type="button" onClick={() => setSections((s) => removeUnit(s, unit.id))} className={link}>
                    {t('re.delete')}
                  </button>
                )}
              </span>
              {busy && <Spinner className="size-3 text-ink-3" />}
            </div>
          )}

          {(unit.state === 'needs_review' || unit.factChangedAt > 0) && !editing && (
            <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] text-ink-2">
              <Icon name="warning" className="size-3.5" />
              {t('re.factChanged')}
              <button type="button" onClick={() => update((u) => ({ ...u, state: u.state === 'needs_review' ? 'confirmed' : u.state, factChangedAt: 0 }))} className="font-medium text-[#0071e3]">
                {t('re.markReviewed')}
              </button>
            </p>
          )}
          {error && <p className="mt-1 text-[12px] text-[#a2524b]">{error}</p>}
          {factNote && <p className="mt-1 text-[12px] text-ink-3">{factNote}</p>}

          {proposal && (
            <div className="mt-2 rounded-xl bg-[#f5f5f7] px-3 py-2.5">
              <p className="text-[12px] font-medium text-ink">{t('re.newFactDetected')}</p>
              <p className="mt-0.5 text-[13px] text-ink-2">“{proposal.text}”</p>
              <p className="mt-0.5 text-[12px] text-ink-3">{t('re.addToBrain')}</p>
              <ProposalActions
                text={proposal.text}
                onConfirm={(text) => confirmProposal(proposal.id, text === proposal.text ? undefined : { text })}
                onDismiss={() => dismissProposal(proposal.id)}
              />
            </div>
          )}

          {sug && !editing && (
            <div className="mt-2 rounded-xl border border-black/[0.06] bg-white px-3 py-2.5">
              <p className="text-[11.5px] font-medium text-ink-3">
                {locked ? t('re.updateAvailable') : t('re.suggested')}
                {sug.engine === 'demo' && ` · ${t('re.demoOptimize')}`}
              </p>
              <p className="mt-1 text-[13.5px] leading-relaxed text-ink">{sug.text}</p>
              {sug.reason && (
                <p className="mt-1 text-[12px] text-ink-3">
                  {t('re.why')}: {sug.reason}
                </p>
              )}
              {sug.requirement && (
                <p className="mt-0.5 text-[12px] text-ink-3">
                  {t('re.requirement')}: {sug.requirement}
                </p>
              )}
              <div className="mt-2 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => update((u) => ({ ...u, text: sug.text, state: u.state === 'locked' ? 'locked' : 'confirmed', suggestion: null, factChangedAt: 0 }))}
                  className="text-[12.5px] font-medium text-[#0071e3]"
                >
                  {locked ? t('re.apply') : t('re.accept')}
                </button>
                {locked ? (
                  <button
                    type="button"
                    onClick={() => {
                      update((u) => ({ ...u, state: 'confirmed', suggestion: null }))
                      startEdit(sug.text)
                    }}
                    className="text-[12.5px] font-medium text-ink-2 hover:text-ink"
                  >
                    {t('re.unlockEdit')}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      update((u) => ({ ...u, suggestion: null }))
                      startEdit(sug.text)
                    }}
                    className="text-[12.5px] font-medium text-ink-2 hover:text-ink"
                  >
                    {t('re.edit')}
                  </button>
                )}
                <button type="button" onClick={() => update((u) => ({ ...u, suggestion: null }))} className="text-[12.5px] font-medium text-ink-3 hover:text-ink">
                  {locked ? t('re.keep') : t('re.reject')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      {picking && (
        <FactPicker
          selected={unit.sourceFactIds}
          onClose={() => setPicking(false)}
          onDone={(ids) => {
            update((u) => ({ ...u, sourceFactIds: ids }))
            setPicking(false)
          }}
        />
      )}
    </div>
  )
}

const SECTION_CATEGORY: Record<string, FactCategory> = { experience: 'experience', projects: 'project', education: 'education', skills: 'skill' }

function removeUnit(s: ResumeSections, unitId: string): ResumeSections {
  const drop = (units: ResumeUnit[]) => units.filter((u) => u.id !== unitId)
  return {
    ...s,
    experience: s.experience.map((e) => ({ ...e, units: drop(e.units) })),
    projects: s.projects.map((e) => ({ ...e, units: drop(e.units) })),
    education: s.education.map((e) => ({ ...e, units: drop(e.units) })),
    skills: drop(s.skills),
  }
}

/** Confirm / Edit / Not Now for a possible new Career Fact. */
export function ProposalActions({ text, onConfirm, onDismiss }: { text: string; onConfirm: (text: string) => void; onDismiss: () => void }) {
  const { t } = useI18n()
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(text)
  return editing ? (
    <div className="mt-2">
      <textarea
        autoFocus
        rows={2}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="block w-full resize-none rounded-lg bg-white px-2.5 py-1.5 text-[13px] text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.08)] focus:outline-none"
      />
      <div className="mt-1.5 flex gap-3">
        <button type="button" disabled={!value.trim()} onClick={() => onConfirm(value.trim())} className="text-[12.5px] font-medium text-[#0071e3]">
          {t('facts.confirm')}
        </button>
        <button type="button" onClick={() => setEditing(false)} className="text-[12.5px] text-ink-3">
          {t('modal.cancel')}
        </button>
      </div>
    </div>
  ) : (
    <div className="mt-1.5 flex gap-3">
      <button type="button" onClick={() => onConfirm(text)} className="text-[12.5px] font-medium text-[#0071e3]">
        {t('facts.confirm')}
      </button>
      <button type="button" onClick={() => setEditing(true)} className="text-[12.5px] font-medium text-ink-2 hover:text-ink">
        {t('facts.edit')}
      </button>
      <button type="button" onClick={onDismiss} className="text-[12.5px] font-medium text-ink-3 hover:text-ink">
        {t('facts.notNow')}
      </button>
    </div>
  )
}

/** New individually-confirmed Career Facts this base résumé doesn't represent. Nothing is added automatically. */
function NewFactsBanner({
  resume,
  facts,
  langName,
  setSections,
  onIgnore,
}: {
  resume: ResumeVersion
  facts: CareerFact[]
  langName: string
  setSections: (fn: (s: ResumeSections) => ResumeSections) => void
  onIgnore: (factId: string) => void
}) {
  const { t } = useI18n()
  const { agent, library } = useCareer()
  const [busy, setBusy] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const trackName = library.tracks.find((x) => x.id === resume.trackId)?.name ?? ''

  const generate = async (f: CareerFact) => {
    setBusy(f.id)
    setErrors((e) => ({ ...e, [f.id]: '' }))
    try {
      // Composed natively from the fact, not translated from the other résumé.
      const r = await agent.draftUnit({ language: resume.language, section: f.category, facts: [factLine(f)], trackName })
      setSections((s) => addUnitForFact(s, f, newUnit(r.text, 'draft', [f.id])))
    } catch (e) {
      setErrors((x) => ({ ...x, [f.id]: errorText(e, t) }))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="rounded-2xl bg-white px-4 py-3 shadow-[0_0_0_1px_rgba(0,0,0,0.08)]">
      <p className="text-[13px] font-semibold text-ink">{t('re.newFacts')}</p>
      <p className="text-[12px] text-ink-3">{t('re.newFactsHint')}</p>
      <div className="mt-2 flex flex-col">
        {facts.map((f) => (
          <div key={f.id} className="border-t border-black/[0.05] py-2.5">
            <p className="text-[13.5px] text-ink">{f.subject ? `${f.subject}: ` : ''}{f.text}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              <button type="button" disabled={!!busy} onClick={() => void generate(f)} className="text-[12.5px] font-medium text-[#0071e3]">
                {t('re.generateDraft', { lang: langName })}
              </button>
              <button type="button" onClick={() => setSections((s) => addUnitForFact(s, f, newUnit('', 'draft', [f.id])))} className="text-[12.5px] font-medium text-ink-2 hover:text-ink">
                {t('re.addManually')}
              </button>
              <button type="button" onClick={() => onIgnore(f.id)} className="text-[12.5px] font-medium text-ink-3 hover:text-ink">
                {t('re.ignore')}
              </button>
              {busy === f.id && <Spinner className="size-3 text-ink-3" />}
            </div>
            {errors[f.id] && <p className="mt-1 text-[12px] text-[#a2524b]">{errors[f.id]}</p>}
          </div>
        ))}
      </div>
    </div>
  )
}
