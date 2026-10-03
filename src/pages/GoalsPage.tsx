import { useState } from 'react'
import { GoalCard } from '../components/goals/GoalCard'
import { Button } from '../components/ui/Button'
import { Icon } from '../components/ui/Icon'
import { Segmented } from '../components/ui/Segmented'
import { useI18n } from '../i18n/context'
import type { MessageKey } from '../i18n/en'
import { CATEGORY_GROUP, type CareerGoal, type ProgressInputs } from '../lib/goals'

type Filter = 'active' | 'completed' | 'all'
const GROUPS = ['jobSearch', 'projects', 'learning', 'other'] as const

/** All goals, grouped. Reached from the Dashboard's "My Goals" (not a top-level tab). */
export function GoalsPage({ goals, inputs, onOpen, onAdd, onBack }: { goals: CareerGoal[]; inputs: ProgressInputs; onOpen: (id: string) => void; onAdd: () => void; onBack: () => void }) {
  const { t } = useI18n()
  const [filter, setFilter] = useState<Filter>('active')
  // Active shows paused goals too (they're kept, just not on the Dashboard); archived only under All.
  const shown = goals.filter((g) => (filter === 'active' ? g.status === 'active' || g.status === 'paused' : filter === 'completed' ? g.status === 'completed' : true))
  const sorted = [...shown].sort((a, b) => (a.priority === b.priority ? (a.deadline || '9999').localeCompare(b.deadline || '9999') : a.priority === 'focus' ? -1 : 1))

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-6 pb-24 sm:px-8">
      <button type="button" onClick={onBack} className="flex items-center gap-1 text-[13px] font-medium text-ink-2 hover:text-ink">
        <Icon name="chevronLeft" className="size-4" />
        {t('nav.board')}
      </button>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[32px] leading-tight font-bold tracking-[-0.03em] text-ink">{t('g.title')}</h2>
          <p className="mt-1.5 max-w-2xl text-[14px] leading-relaxed text-ink-2">{t('g.intro')}</p>
        </div>
        <Button variant="primary" icon="plus" onClick={onAdd}>
          {t('g.add')}
        </Button>
      </div>
      <div className="mt-6">
        <Segmented<Filter>
          label={t('g.title')}
          value={filter}
          onChange={setFilter}
          options={(['active', 'completed', 'all'] as const).map((f) => ({ value: f, label: t(`g.filter.${f}` as MessageKey) }))}
        />
      </div>
      {sorted.length === 0 ? (
        <p className="mt-6 rounded-3xl border border-dashed border-black/[0.1] px-4 py-10 text-center text-[13px] text-ink-3">{t('g.empty')}</p>
      ) : (
        GROUPS.map((group) => {
          const list = sorted.filter((g) => CATEGORY_GROUP[g.category] === group)
          if (!list.length) return null
          return (
            <section key={group} className="mt-8">
              <h3 className="mb-3 text-[13px] font-semibold tracking-wide text-ink-3 uppercase">{t(`g.group.${group}` as MessageKey)}</h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((g) => (
                  <GoalCard key={g.id} goal={g} inputs={inputs} onOpen={() => onOpen(g.id)} />
                ))}
              </div>
            </section>
          )
        })
      )}
    </div>
  )
}
