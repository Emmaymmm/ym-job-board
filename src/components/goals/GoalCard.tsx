import { useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { formatRelativeDate } from '../../lib/format'
import { goalHealth, goalProgress, type CareerGoal, type ProgressInputs } from '../../lib/goals'
import { cn } from '../../lib/format'
import { GoalProgressBar } from './GoalProgressBar'

export function GoalCard({ goal, inputs, onOpen, compact }: { goal: CareerGoal; inputs: ProgressInputs; onOpen: () => void; compact?: boolean }) {
  const { t, locale } = useI18n()
  const p = goalProgress(goal, inputs)
  const health = goalHealth(goal, p)
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        'flex min-w-0 flex-col rounded-2xl border border-black/[0.04] bg-white text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-shadow hover:shadow-[0_8px_24px_-6px_rgba(0,0,0,0.08)]',
        compact ? 'p-3.5' : 'p-4',
        goal.status !== 'active' && 'opacity-70',
      )}
    >
      <span className="flex items-start gap-2">
        <span className="min-w-0 flex-1 text-[14px] leading-5 font-semibold text-ink">{goal.title}</span>
        {goal.priority === 'focus' && <span className="shrink-0 rounded-full bg-black/[0.05] px-2 py-0.5 text-[10.5px] font-medium text-ink-2">{t('g.focus')}</span>}
      </span>
      <span className="mt-2.5 block">
        <GoalProgressBar goal={goal} progress={p} />
      </span>
      <span className="mt-2 text-[11.5px] text-ink-3">
        {goal.status === 'active' ? t(`g.health.${health}` as MessageKey) : t(`g.status.${goal.status}` as MessageKey)}
        {' · '}
        {goal.deadline ? t('g.due', { date: formatRelativeDate(goal.deadline, t, locale) }) : t('g.noDeadline')}
      </span>
    </button>
  )
}
