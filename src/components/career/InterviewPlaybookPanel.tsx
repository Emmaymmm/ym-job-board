import { useState } from 'react'
import { useCareer } from '../../career/context'
import { useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { useInterviews } from '../../interview/context'
import { factLine } from '../../lib/careerFacts'
import { CORE_KEYS, coreUpdateAvailable, PRINCIPLES, type CoreKey, type CoreLang, type CoreVersion } from '../../lib/interviewPlaybook'
import { VersionEditor } from '../interview/VersionEditor'
import { Icon } from '../ui/Icon'
import { Segmented } from '../ui/Segmented'
import { Group } from '../ui/Sheet'

/** Career Brain → Interview: the Interview Playbook and a few reusable Core Answers. */
export function InterviewPlaybookPanel() {
  const { t } = useI18n()
  const { playbook, setPlaybook } = useInterviews()
  const [rule, setRule] = useState('')
  const add = () => {
    if (!rule.trim()) return
    setPlaybook((p) => ({ rules: [...p.rules, rule.trim()] }))
    setRule('')
  }
  return (
    <div className="flex flex-col gap-8">
      <section>
        <h3 className="text-[19px] font-semibold tracking-[-0.015em] text-ink">{t('pb.title')}</h3>
        <p className="mt-1 mb-4 text-[13px] leading-relaxed text-ink-3">{t('pb.intro')}</p>
        <div className="grid gap-6 md:grid-cols-2">
          <Group title={t('pb.general')} footer={t('pb.generalHint')}>
            {PRINCIPLES.map((p) => (
              <div key={p} className="border-b border-black/[0.06] px-4 py-2.5 last:border-0">
                <p className="text-[13.5px] font-medium text-ink">{t(`princ.${p}` as MessageKey)}</p>
                <p className="text-[12.5px] text-ink-3">{t(`princ.${p}.d` as MessageKey)}</p>
              </div>
            ))}
          </Group>
          <Group title={t('pb.mine')} footer={t('pb.mineHint')}>
            {playbook.rules.map((r, i) => (
              <div key={i} className="flex min-h-11 items-center gap-2 border-b border-black/[0.06] px-4">
                <input
                  value={r}
                  onChange={(e) => setPlaybook((p) => ({ rules: p.rules.map((x, j) => (j === i ? e.target.value : x)) }))}
                  onBlur={() => setPlaybook((p) => ({ rules: p.rules.filter((x) => x.trim()) }))}
                  aria-label={t('pb.rule')}
                  className="min-w-0 flex-1 bg-transparent py-2.5 text-[13.5px] text-ink focus:outline-none"
                />
                <button type="button" aria-label={t('pb.remove')} onClick={() => setPlaybook((p) => ({ rules: p.rules.filter((_, j) => j !== i) }))} className="text-ink-3 hover:text-ink">
                  <Icon name="close" className="size-3.5" />
                </button>
              </div>
            ))}
            <div className="flex min-h-11 items-center gap-2 px-4">
              <input value={rule} onChange={(e) => setRule(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder={t('pb.addPh')} className="min-w-0 flex-1 bg-transparent py-2.5 text-[13.5px] text-ink placeholder:text-ink-3/70 focus:outline-none" />
              <button type="button" disabled={!rule.trim()} onClick={add} className="text-[13px] font-medium text-[#0071e3] disabled:text-ink-3">
                {t('gp.add')}
              </button>
            </div>
          </Group>
        </div>
      </section>

      <section>
        <h3 className="text-[19px] font-semibold tracking-[-0.015em] text-ink">{t('ca.title')}</h3>
        <p className="mt-1 mb-4 text-[13px] leading-relaxed text-ink-3">{t('ca.intro')}</p>
        <div className="flex flex-col gap-4">
          {CORE_KEYS.map((k) => (
            <CoreAnswer key={k} k={k} />
          ))}
        </div>
      </section>
    </div>
  )
}

function CoreAnswer({ k }: { k: CoreKey }) {
  const { t, lang: uiLang } = useI18n()
  const { facts, mode } = useCareer()
  const { coreAnswers, setCoreAnswers, agent, playbook } = useInterviews()
  const [lang, setLang] = useState<CoreLang>(uiLang)
  const v = coreAnswers[k]?.[lang]
  const set = (fn: (v: CoreVersion) => CoreVersion) =>
    setCoreAnswers((c) => {
      const cur: CoreVersion = c[k]?.[lang] ?? { text: '', state: 'draft', writtenAt: Date.now(), suggestion: null }
      // Each language is its own wording: only this language changes.
      return { ...c, [k]: { ...c[k], [lang]: fn(cur) } }
    })
  const optimize = async () => {
    if (!v) return
    const r = await agent.optimizeAnswer({ language: lang, kind: 'core_answer', question: t(`ca.${k}` as MessageKey), text: v.text, facts: facts.filter((f) => f.origin !== 'profile_extract').slice(-20).map(factLine), playbook: playbook.rules, job: null })
    set((cur) => ({ ...cur, suggestion: { text: r.text, reasons: r.reasons, engine: mode === 'claude' ? 'ai' : 'demo', createdAt: Date.now() } }))
  }
  return (
    <div className="rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-[15px] font-semibold text-ink">{t(`ca.${k}` as MessageKey)}</p>
        <Segmented<CoreLang>
          label={t('sb.lang')}
          size="sm"
          value={lang}
          onChange={setLang}
          options={[
            { value: 'en', label: 'EN' },
            { value: 'zh', label: '中文' },
          ]}
        />
      </div>
      <VersionEditor
        key={lang}
        text={v?.text ?? ''}
        state={v?.state ?? 'draft'}
        suggestion={v?.suggestion ?? null}
        updateAvailable={coreUpdateAvailable(v, facts)}
        placeholder={t('ca.ph')}
        onText={(text) => set((cur) => ({ ...cur, text, writtenAt: cur.text ? cur.writtenAt : Date.now() }))}
        onState={(state) => set((cur) => ({ ...cur, state: state === 'needs_review' ? 'draft' : state, ...(state === 'confirmed' ? { writtenAt: Date.now() } : {}) }))}
        onAccept={(text) => set((cur) => ({ ...cur, text, state: cur.state === 'locked' ? 'locked' : 'confirmed', suggestion: null, writtenAt: Date.now() }))}
        onReject={() => set((cur) => ({ ...cur, suggestion: null }))}
        onOptimize={optimize}
      />
    </div>
  )
}
