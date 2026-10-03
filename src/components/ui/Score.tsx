import { useI18n } from '../../i18n/context'
import { cn } from '../../lib/format'
import { clampScore, scoreTone } from '../../lib/score'

export function ScoreRing({ score, size = 56 }: { score: number; size?: number }) {
  const value = clampScore(score)
  const tone = scoreTone(value)
  const r = 15.5
  const c = 2 * Math.PI * r
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 36 36" className="size-full -rotate-90">
        <circle cx="18" cy="18" r={r} fill="none" stroke="rgba(0,0,0,0.06)" strokeWidth="3" />
        <circle
          cx="18"
          cy="18"
          r={r}
          fill="none"
          stroke={tone.ring}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={`${(value / 100) * c} ${c}`}
          className="transition-[stroke-dasharray] duration-700 ease-out"
        />
      </svg>
      <span
        className={cn('absolute inset-0 grid place-items-center font-semibold tabular-nums', tone.text)}
        style={{ fontSize: size * 0.3 }}
      >
        {value}
      </span>
    </div>
  )
}

export function ScorePill({ score, className }: { score: number; className?: string }) {
  const { t } = useI18n()
  const value = clampScore(score)
  const tone = scoreTone(value)
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums', tone.tint, tone.text, className)}>
      <span className="size-1.5 rounded-full" style={{ background: tone.ring }} />
      {t('card.fit', { n: value })}
    </span>
  )
}
