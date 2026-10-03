import { useState, type ReactNode } from 'react'
import { useAssistant } from '../../assistant/context'
import { useCareer } from '../../career/context'
import { useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { emptyEducation, emptyExperience, filledPersonal, prefillFromResume, skillsFromFacts, type ApplicationProfile } from '../../lib/applicationProfile'
import { cn } from '../../lib/format'
import type { AutofillPersonal } from '../../shared/autofill'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Group, NavButton, Sheet } from '../ui/Sheet'

const PERSONAL: Array<keyof AutofillPersonal> = ['firstName', 'lastName', 'preferredName', 'email', 'phoneCountryCode', 'phoneNumber', 'city', 'country', 'address', 'linkedin', 'website', 'portfolio', 'github']
const input = 'min-w-0 flex-1 bg-transparent py-2.5 text-right text-[14px] text-ink placeholder:text-ink-3/70 focus:outline-none'

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-h-11 items-center gap-4 border-b border-black/[0.06] px-4 last:border-0">
      <span className="w-32 shrink-0 text-[13.5px] text-ink">{label}</span>
      {children}
    </label>
  )
}

/** Settings → Application Assistant: extension status, profile sync, Application Profile, suggested updates. */
export function ApplicationAssistantSheet({ onClose }: { onClose: () => void }) {
  const { t, locale } = useI18n()
  const api = useAssistant()
  const { library, facts } = useCareer()
  const [draft, setDraft] = useState<ApplicationProfile>(() => structuredClone(api.appProfile))
  const [syncNote, setSyncNote] = useState('')
  const [syncing, setSyncing] = useState(false)
  const [resumeId, setResumeId] = useState('')
  const dirty = JSON.stringify(draft) !== JSON.stringify(api.appProfile)
  const c = api.content
  const bases = library.resumes.filter((r) => !r.archived)

  const sync = async () => {
    if (dirty) api.saveProfile(draft)
    setSyncing(true)
    setSyncNote('')
    const ok = await api.syncNow()
    setSyncing(false)
    setSyncNote(t(ok ? 'aa.syncOk' : 'aa.syncFail'))
  }
  const setPersonal = (k: keyof AutofillPersonal, v: string) => setDraft((d) => ({ ...d, personal: { ...d.personal, [k]: v } }))

  return (
    <Sheet
      onClose={onClose}
      labelledBy="aa-title"
      className="sm:max-w-[600px]"
      nav={[
        <NavButton key="l" onClick={onClose}>
          {t('modal.done')}
        </NavButton>,
        <h2 key="c" id="aa-title" className="text-[15px] font-semibold text-ink">
          {t('aa.title')}
        </h2>,
        <NavButton key="r" strong disabled={!dirty} onClick={() => api.saveProfile(draft)}>
          {t('aa.save')}
        </NavButton>,
      ]}
    >
      <div className="flex flex-col gap-6 overflow-y-auto px-4 py-5">
        <p className="px-1 text-[12.5px] leading-relaxed text-ink-2">{t('aa.intro')}</p>

        <Group title={t('aa.extension')} footer={api.extension ? undefined : t('aa.setup')}>
          <div className="flex min-h-11 items-center gap-3 px-4 py-2">
            <span className={cn('size-2 rounded-full', api.extension ? 'bg-ink' : 'bg-ink-3/40')} />
            <span className="flex-1 text-[14px] text-ink">{api.extension ? t('aa.installed', { v: api.extension.version }) : t('aa.notDetected')}</span>
          </div>
        </Group>

        <Group title={t('aa.sync')} footer={t('aa.notShared')}>
          <div className="flex min-h-11 items-center gap-3 border-b border-black/[0.06] px-4 py-2">
            <span className="flex-1 text-[14px] text-ink">{t(`aa.status.${api.status}` as MessageKey)}</span>
            <span className="text-[12.5px] text-ink-3">{api.meta.syncedAt ? t('aa.lastSynced', { when: new Date(api.meta.syncedAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) }) : ''}</span>
          </div>
          <p className="border-b border-black/[0.06] px-4 py-2.5 text-[12.5px] leading-relaxed text-ink-2">
            {t('aa.shared', { fields: filledPersonal(c.personal) + c.education.length + c.experiences.length, answers: c.applicationAnswers.length, resumes: c.resumeReferences.length, apps: c.applications.length, facts: c.facts.length, stories: c.stories.length })}
          </p>
          <div className="flex flex-wrap items-center gap-3 px-4 py-3">
            <Button variant="primary" loading={syncing} disabled={!api.extension} onClick={() => void sync()}>
              {t('aa.syncBtn')}
            </Button>
            {syncNote && <span className="text-[12.5px] text-ink-2">{syncNote}</span>}
          </div>
        </Group>

        {api.inbox.length > 0 && (
          <Group title={t('aa.inbox')} footer={t('aa.inboxHint')}>
            {api.inbox.map((x) => (
              <div key={x.id} className="border-b border-black/[0.06] px-4 py-2.5 last:border-0">
                <p className="text-[13.5px] text-ink">{x.label}</p>
                <p className="text-[12.5px] text-ink-2">
                  {t('aa.current')}: {x.from || '—'} → {t('aa.new')}: <span className="text-ink">{x.to}</span>
                  {x.kind === 'answer_update' && <span className="text-ink-3"> · {t('aa.answerLib')}</span>}
                </p>
                <div className="mt-1.5 flex gap-4">
                  <button
                    type="button"
                    onClick={() => {
                      api.applyInbox(x)
                      if (x.kind === 'profile_update') setDraft((d) => applyPath(d, x.field, x.to))
                    }}
                    className="text-[12.5px] font-medium text-[#0071e3]"
                  >
                    {t('aa.apply')}
                  </button>
                  <button type="button" onClick={() => api.dismissInbox(x.id)} className="text-[12.5px] font-medium text-ink-3">
                    {t('facts.notNow')}
                  </button>
                </div>
              </div>
            ))}
          </Group>
        )}

        <div>
          <div className="flex flex-wrap items-end gap-3 px-1 pb-1.5">
            <p className="min-w-0 flex-1 text-[12px] font-medium tracking-wide text-ink-3 uppercase">{t('aa.profile')}</p>
            <span className="text-[12px] text-ink-3">{dirty ? t('aa.unsaved') : api.appProfile.confirmedAt ? t('aa.confirmed', { when: new Date(api.appProfile.confirmedAt).toLocaleDateString(locale) }) : t('aa.notConfirmed')}</span>
          </div>
          <p className="px-1 pb-2 text-[12px] leading-relaxed text-ink-3">{t('aa.profileHint')}</p>
          <div className="flex flex-wrap items-center gap-2 px-1 pb-3">
            <select value={resumeId} onChange={(e) => setResumeId(e.target.value)} className="h-9 min-w-0 flex-1 rounded-xl bg-white px-2 text-[13px] text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.06)]">
              <option value="">{t('aa.fromResume')}</option>
              {bases.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <Button
              disabled={!resumeId}
              onClick={() => {
                const r = library.resumes.find((x) => x.id === resumeId)
                if (r) setDraft((d) => prefillFromResume(d, r))
              }}
            >
              {t('aa.prefill')}
            </Button>
          </div>
          <Group>
            {PERSONAL.map((k) => (
              <Row key={k} label={t(`aa.f.${k}` as MessageKey)}>
                <input className={input} value={draft.personal[k]} onChange={(e) => setPersonal(k, e.target.value)} />
              </Row>
            ))}
          </Group>
        </div>

        <ListEditor
          title={t('aa.education')}
          items={draft.education}
          fields={['school', 'degree', 'major', 'start', 'end']}
          onChange={(education) => setDraft((d) => ({ ...d, education }))}
          make={emptyEducation}
          prefix="edu"
        />
        <ListEditor
          title={t('aa.experience')}
          items={draft.experiences}
          fields={['company', 'title', 'start', 'end', 'summary']}
          onChange={(experiences) => setDraft((d) => ({ ...d, experiences }))}
          make={emptyExperience}
          prefix="exp"
          current
        />

        <Group title={t('aa.skills')} footer={t('aa.skillsHint')}>
          <textarea
            rows={2}
            value={draft.skills.join(', ')}
            onChange={(e) => setDraft((d) => ({ ...d, skills: e.target.value.split(/[,，、]/).map((s) => s.trim()).filter((s, i, a) => s || i === a.length - 1) }))}
            className="block w-full resize-none bg-transparent px-4 py-3 text-[14px] text-ink focus:outline-none"
          />
          <button type="button" onClick={() => setDraft((d) => ({ ...d, skills: [...new Set([...d.skills.filter(Boolean), ...skillsFromFacts(facts)])] }))} className="w-full border-t border-black/[0.06] px-4 py-2.5 text-left text-[13px] font-medium text-[#0071e3]">
            + {t('aa.skillsFromFacts')}
          </button>
        </Group>

        <Button variant="primary" disabled={!dirty} onClick={() => api.saveProfile({ ...draft, skills: draft.skills.filter(Boolean) })}>
          <Icon name="check" className="size-4" />
          {t('aa.saveConfirm')}
        </Button>
      </div>
    </Sheet>
  )
}

function applyPath(p: ApplicationProfile, path: string, value: string): ApplicationProfile {
  const next = structuredClone(p) as unknown as Record<string, unknown>
  const parts = path.split('.')
  let cur: Record<string, unknown> = next
  for (const k of parts.slice(0, -1)) cur = (cur[k] ?? {}) as Record<string, unknown>
  if (typeof cur[parts.at(-1)!] === 'string') cur[parts.at(-1)!] = value
  return next as unknown as ApplicationProfile
}

function ListEditor<T extends object>({ title, items, fields, onChange, make, prefix, current }: { title: string; items: T[]; fields: Array<keyof T & string>; onChange: (v: T[]) => void; make: () => T; prefix: string; current?: boolean }) {
  const { t } = useI18n()
  const set = (i: number, k: keyof T, v: string | boolean) => onChange(items.map((x, j) => (j === i ? { ...x, [k]: v } : x)))
  return (
    <div>
      <p className="px-1 pb-1.5 text-[12px] font-medium tracking-wide text-ink-3 uppercase">{title}</p>
      <div className="flex flex-col gap-3">
        {items.map((it, i) => (
          <Group key={i}>
            {fields.map((k) => (
              <Row key={k} label={t(`aa.${prefix}.${k}` as MessageKey)}>
                <input className={input} value={String((it as Record<string, unknown>)[k] ?? '')} placeholder={k === 'start' || k === 'end' ? 'YYYY-MM' : ''} onChange={(e) => set(i, k, e.target.value)} />
              </Row>
            ))}
            {current && (
              <label className="flex min-h-11 items-center gap-3 border-b border-black/[0.06] px-4">
                <span className="flex-1 text-[13.5px] text-ink">{t('aa.exp.current')}</span>
                <input type="checkbox" checked={!!(it as Record<string, unknown>).current} onChange={(e) => set(i, 'current' as keyof T, e.target.checked)} />
              </label>
            )}
            <button type="button" onClick={() => onChange(items.filter((_, j) => j !== i))} className="w-full px-4 py-2.5 text-left text-[13px] text-[#d70015]">
              {t('aa.remove')}
            </button>
          </Group>
        ))}
        <button type="button" onClick={() => onChange([...items, make()])} className="self-start px-1 text-[13px] font-medium text-[#0071e3]">
          + {t('aa.add')}
        </button>
      </div>
    </div>
  )
}
