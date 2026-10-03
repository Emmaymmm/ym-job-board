import { useState } from 'react'
import { useCareer } from '../../career/context'
import { useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { NavButton, Sheet } from '../ui/Sheet'

/** Choose which Career Facts a résumé bullet expresses. */
export function FactPicker({ selected, onDone, onClose }: { selected: string[]; onDone: (ids: string[]) => void; onClose: () => void }) {
  const { t } = useI18n()
  const { facts } = useCareer()
  const [ids, setIds] = useState(new Set(selected))
  const [q, setQ] = useState('')
  const shown = facts.filter((f) => !q || `${f.subject} ${f.text}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <Sheet
      onClose={onClose}
      labelledBy="fact-picker-title"
      nav={[
        <NavButton key="l" onClick={onClose}>
          {t('modal.cancel')}
        </NavButton>,
        <h2 key="c" id="fact-picker-title" className="text-[15px] font-semibold text-ink">
          {t('re.linkTitle')}
        </h2>,
        <NavButton key="r" strong onClick={() => onDone([...ids])}>
          {t('modal.done')}
        </NavButton>,
      ]}
    >
      <div className="flex flex-col gap-3 overflow-y-auto px-4 pt-4 pb-6 sm:px-5">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('header.search')}
          className="h-9 rounded-xl bg-black/[0.05] px-3 text-[13px] text-ink placeholder:text-ink-3 focus:bg-white focus:outline-none"
        />
        {facts.length === 0 && <p className="px-1 text-[13px] text-ink-3">{t('facts.empty')}</p>}
        <div className="overflow-hidden rounded-2xl bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.03)]">
          {shown.map((f) => (
            <label key={f.id} className="flex cursor-pointer items-start gap-3 border-b border-black/[0.05] px-4 py-2.5 last:border-0">
              <input
                type="checkbox"
                checked={ids.has(f.id)}
                onChange={(e) =>
                  setIds((prev) => {
                    const next = new Set(prev)
                    if (e.target.checked) next.add(f.id)
                    else next.delete(f.id)
                    return next
                  })
                }
                className="mt-1 accent-[#1d1d1f]"
              />
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] text-ink">{f.text}</span>
                <span className="block text-[11.5px] text-ink-3">
                  {t(`cat.${f.category}` as MessageKey)}
                  {f.subject && ` · ${f.subject}`}
                </span>
              </span>
            </label>
          ))}
        </div>
      </div>
    </Sheet>
  )
}
