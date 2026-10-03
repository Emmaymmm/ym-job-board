import { useI18n } from '../../i18n/context'
import type { CareerGoal, GoalProgress } from '../../lib/goals'

/** "18 / 30 applications" with a quiet bar. No streaks, no trophies. */
export function GoalProgressBar({ goal, progress }: { goal: CareerGoal; progress: GoalProgress }) {
  const { t } = useI18n()
  const pct = progress.target > 0 ? Math.min(100, Math.round((progress.current / progress.target) * 100)) : 0
  const unit =
    goal.progressMode === 'checklist'
      ? t('g.unit.checkpoints')
      : goal.progressSource === 'resume_finalized'
        ? t('g.unit.bullets')
        : goal.unit
  return (
    <div>
      <p className="text-[13px] text-ink tabular-nums">
        <span className="text-[17px] font-semibold">{progress.current}</span>
        <span className="text-ink-3"> / {progress.target}</span>
        {unit && <span className="ml-1.5 text-ink-2">{unit}</span>}
      </p>
      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-black/[0.07]" role="progressbar" aria-valuenow={progress.current} aria-valuemin={0} aria-valuemax={progress.target}>
        <div className="h-full rounded-full bg-ink transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}
