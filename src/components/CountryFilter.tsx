import { useMemo } from 'react'
import { useI18n } from '../i18n/context'
import { CHINA, countryFilterLabel, countryLabel, countryOf, SEA_MAIN, type CountryFilterValue } from '../lib/countries'
import { cn } from '../lib/format'
import type { Job } from '../types/job'


export function Chip({ active, label, count, onClick }: { active: boolean; label: string; count: number; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors',
        active ? 'bg-ink text-white' : 'bg-black/[0.05] text-ink-2 hover:bg-black/[0.08] hover:text-ink',
      )}
    >
      {label}
      <span className={cn('tabular-nums', active ? 'text-white/70' : 'text-ink-3')}>{count}</span>
    </button>
  )
}

/** Board filter: All · China · Southeast Asia · Singapore · Malaysia · each other country the board has. */
export function CountryFilter({ jobs, value, onChange }: { jobs: Job[]; value: CountryFilterValue; onChange: (v: CountryFilterValue) => void }) {
  const { lang } = useI18n()
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const j of jobs) m.set(countryOf(j), (m.get(countryOf(j)) ?? 0) + 1)
    return m
  }, [jobs])
  const china = counts.get(CHINA) ?? 0
  // A remembered country with no jobs left still shows (at 0) so it can be cleared.
  const entries = [...counts.entries()]
  if (value.startsWith('c:') && !counts.has(value.slice(2))) entries.push([value.slice(2), 0])
  // Singapore and Malaysia always come first (even at 0); other countries follow by count.
  for (const c of SEA_MAIN) if (!counts.has(c)) entries.push([c, 0])
  const rank = (c: string) => (SEA_MAIN as readonly string[]).indexOf(c)
  const others = entries
    .filter(([c]) => c !== CHINA)
    .sort((a, b) => (rank(a[0]) < 0 ? 9 : rank(a[0])) - (rank(b[0]) < 0 ? 9 : rank(b[0])) || b[1] - a[1] || a[0].localeCompare(b[0]))
  const outside = others.reduce((n, [, k]) => n + k, 0)
  if (!jobs.length) return null

  return (
    <div role="group" aria-label={lang === 'zh' ? '按国家筛选' : 'Filter by country'} className="-mt-2 flex gap-2 overflow-x-auto px-4 pb-4 sm:px-8">
      <Chip active={value === 'all'} label={countryFilterLabel('all', lang)} count={jobs.length} onClick={() => onChange('all')} />
      <Chip active={value === 'cn'} label={countryFilterLabel('cn', lang)} count={china} onClick={() => onChange('cn')} />
      <Chip active={value === 'intl'} label={countryFilterLabel('intl', lang)} count={outside} onClick={() => onChange('intl')} />
      {others.length > 0 && <span aria-hidden className="mx-1 my-1.5 w-px shrink-0 bg-black/[0.08]" />}
      {others.map(([c, n]) => (
        <Chip key={c || '-'} active={value === `c:${c}`} label={countryLabel(c, lang)} count={n} onClick={() => onChange(`c:${c}`)} />
      ))}
    </div>
  )
}
