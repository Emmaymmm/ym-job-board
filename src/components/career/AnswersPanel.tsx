import { useState } from 'react'
import { useCareer } from '../../career/context'
import { useI18n } from '../../i18n/context'
import { ANSWER_QUESTIONS, type AnswerKey } from '../../lib/answers'
import { MARKETS } from '../../lib/markets'
import type { PlaybookId } from '../../lib/playbooks'
import { Group } from '../ui/Sheet'

const PLAYBOOK_NAMES: Record<PlaybookId, string> = { boss: 'BOSS直聘', linkedin: 'LinkedIn', xiaohongshu: 'Xiaohongshu / 小红书' }

/** Application Answer Library + Outreach Playbooks (Career Brain). */
export function AnswersPanel() {
  const { t, lang } = useI18n()
  const { answers, setAnswers, playbooks, setPlaybooks } = useCareer()
  const setAnswer = (key: AnswerKey, scope: 'any' | 'cn' | 'my', value: string) =>
    setAnswers((a) => ({ ...a, [key]: { ...a[key], [scope]: value } }))
  const field = 'block w-full resize-y rounded-lg bg-black/[0.04] px-2.5 py-1.5 text-[13px] text-ink placeholder:text-ink-3/70 focus:bg-white focus:outline-none'

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h3 className="text-[19px] font-semibold tracking-[-0.015em] text-ink">{lang === 'zh' ? '申请答案库' : 'Application Answer Library'}</h3>
        <p className="mt-1 mb-4 max-w-2xl text-[13px] leading-relaxed text-ink-3">
          {lang === 'zh'
            ? '事实类问题会直接建议这里保存的答案；开放式问题会以这里的内容为参考，针对每个岗位重新起草。中国和东南亚的答案可以不同。'
            : 'Factual questions reuse these saved answers; open-ended ones use them as notes and are drafted fresh for each job. China and Southeast Asia answers can differ.'}
        </p>
        <div className="flex flex-col gap-3">
          {ANSWER_QUESTIONS.map((q) => (
            <div key={q.key} className="rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
              <p className="text-[14px] font-medium text-ink">
                {q.label[lang]}
                <span className="ml-2 text-[11.5px] font-normal text-ink-3">{q.kind === 'open' ? (lang === 'zh' ? '开放式 · 每次起草' : 'Open-ended · drafted per job') : lang === 'zh' ? '事实类' : 'Factual'}</span>
              </p>
              <div className="mt-2 grid gap-2 md:grid-cols-3">
                {(['any', 'cn', 'my'] as const).map((scope) => (
                  <label key={scope} className="block">
                    <span className="text-[11.5px] text-ink-3">{scope === 'any' ? (lang === 'zh' ? '通用' : 'Both markets') : MARKETS[scope].label[lang]}</span>
                    <textarea rows={2} value={answers[q.key]?.[scope] ?? ''} onChange={(e) => setAnswer(q.key, scope, e.target.value)} className={field} />
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div>
        <h3 className="text-[19px] font-semibold tracking-[-0.015em] text-ink">{lang === 'zh' ? '外联话术' : 'Outreach Playbooks'}</h3>
        <p className="mt-1 mb-4 max-w-2xl text-[13px] leading-relaxed text-ink-3">
          {lang === 'zh' ? '生成招呼语和私信时遵循的规则。只有你可以修改；学习建议也需要你接受才会加入。' : 'Rules every generated greeting and message follows. Only you change them; learning proposals need your approval.'}
        </p>
        <div className="grid gap-4 lg:grid-cols-3">
          {(Object.keys(PLAYBOOK_NAMES) as PlaybookId[]).map((id) => (
            <Group key={id} title={PLAYBOOK_NAMES[id]}>
              {playbooks[id].map((rule, i) => (
                <PlaybookRule
                  key={`${id}-${i}`}
                  value={rule}
                  onChange={(v) => setPlaybooks((p) => ({ ...p, [id]: p[id].map((x, j) => (j === i ? v : x)) }))}
                  onRemove={() => setPlaybooks((p) => ({ ...p, [id]: p[id].filter((_, j) => j !== i) }))}
                />
              ))}
              <AddRule onAdd={(v) => setPlaybooks((p) => ({ ...p, [id]: [...p[id], v] }))} placeholder={t('d.st.addPh')} />
            </Group>
          ))}
        </div>
      </div>
    </div>
  )
}

function PlaybookRule({ value, onChange, onRemove }: { value: string; onChange: (v: string) => void; onRemove: () => void }) {
  const { t } = useI18n()
  return (
    <div className="group flex items-start gap-2 border-b border-black/[0.05] px-4 py-2 last:border-0">
      <span className="mt-[9px] size-1 shrink-0 rounded-full bg-ink-3/60" />
      <textarea rows={1} value={value} onChange={(e) => onChange(e.target.value)} className="min-w-0 flex-1 resize-none bg-transparent text-[13px] leading-relaxed text-ink focus:outline-none [field-sizing:content]" />
      <button type="button" onClick={onRemove} aria-label={t('re.delete')} className="text-[12px] text-ink-3 opacity-100 hover:text-[#d70015] sm:opacity-0 sm:group-hover:opacity-100">
        ×
      </button>
    </div>
  )
}

function AddRule({ onAdd, placeholder }: { onAdd: (v: string) => void; placeholder: string }) {
  const [v, setV] = useState('')
  return (
    <input
      value={v}
      onChange={(e) => setV(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && v.trim()) {
          onAdd(v.trim())
          setV('')
        }
      }}
      placeholder={placeholder}
      className="block w-full bg-transparent px-4 py-2.5 text-[13px] text-ink placeholder:text-ink-3 focus:outline-none"
    />
  )
}
