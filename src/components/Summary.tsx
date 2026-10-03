import type { TFunction } from '../i18n/context'
import { useI18n } from '../i18n/context'
import { MARKETS } from '../lib/markets'
import { useMarket } from '../market/context'
import type { Job } from '../types/job'

interface Stat {
  label: string
  value: number | string
  hint?: string
}

function summarize(jobs: Job[], t: TFunction): Stat[] {
  const count = (...stages: Job['status'][]) => jobs.filter((j) => stages.includes(j.status)).length
  const submitted = jobs.length - count('wishlist')
  const progressed = count('oa', 'interviewing', 'offer')
  return [
    { label: t('summary.tracking'), value: jobs.length },
    { label: t('summary.inProgress'), value: count('applied', 'oa', 'interviewing'), hint: t('summary.inProgressHint') },
    { label: t('summary.interviews'), value: count('interviewing') },
    { label: t('summary.offers'), value: count('offer') },
    {
      label: t('summary.responseRate'),
      value: submitted ? `${Math.round((progressed / submitted) * 100)}%` : '—',
      hint: t('summary.responseRateHint'),
    },
  ]
}

export function Summary({ jobs }: { jobs: Job[] }) {
  const { t, locale, lang } = useI18n()
  const { market } = useMarket()
  const today = new Intl.DateTimeFormat(locale, { weekday: 'long', month: 'long', day: 'numeric' }).format()
  return (
    <div className="px-4 pt-8 pb-7 sm:px-8">
      <p className="text-[13px] font-medium text-ink-3">
        {today} · {MARKETS[market].label[lang]}
      </p>
      <h2 className="mt-0.5 text-[32px] leading-tight font-bold tracking-[-0.03em] text-ink">{t('summary.pipeline')}</h2>

      <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {summarize(jobs, t).map((s) => (
          <div
            key={s.label}
            title={s.hint}
            className="rounded-2xl border border-black/[0.04] bg-white/70 px-4 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] backdrop-blur-md"
          >
            <dt className="text-[12px] font-medium text-ink-3">{s.label}</dt>
            <dd className="mt-1 text-[24px] leading-none font-semibold tracking-[-0.02em] text-ink tabular-nums">
              {s.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
