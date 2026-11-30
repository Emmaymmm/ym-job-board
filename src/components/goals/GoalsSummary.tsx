import { useI18n } from '../../i18n/context'
import { dashboardGoals, type CareerGoal, type ProgressInputs } from '../../lib/goals'
import type { Market } from '../../lib/markets'
import { Icon } from '../ui/Icon'
import { GoalCard } from './GoalCard'

/** Dashboard: up to three active goals, Focus first. Paused goals never appear here. */
export function GoalsSummary({ goals, inputs, market, onOpen, onAdd, onViewAll }: { goals: CareerGoal[]; inputs: ProgressInputs; market?: Market; onOpen: (id: string) => void; onAdd: () => void; onViewAll: () => void }) {
  const { t } = useI18n()
  const shown = dashboardGoals(goals, market, 3)
  return (
    <section className="px-4 pb-7 sm:px-8" aria-labelledby="goals-title">
      <div className="mb-3 flex items-center gap-3">
        <h2 id="goals-title" className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
          {t('g.myGoals')}
        </h2>
        <button type="button" onClick={onAdd} className="text-[12.5px] font-medium text-[#0071e3] hover:underline">
          + {t('g.add')}
        </button>
        <button type="button" onClick={onViewAll} className="ml-auto flex items-center gap-0.5 text-[12.5px] font-medium text-ink-2 hover:text-ink">
          {t('g.viewAll')}
          <Icon name="chevronRight" className="size-3.5" />
        </button>
      </div>
      {shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-black/[0.08] px-4 py-4 text-[13px] text-ink-3">{t('g.emptyDash')}</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((g) => (
            <GoalCard key={g.id} goal={g} inputs={inputs} onOpen={() => onOpen(g.id)} compact />
          ))}
        </div>
      )}
    </section>
  )
}
