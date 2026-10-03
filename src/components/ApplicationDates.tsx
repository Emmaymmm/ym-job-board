import { useI18n } from '../i18n/context'
import type { MessageKey } from '../i18n/en'
import { Group } from './ui/Sheet'
import { Switch } from './ui/Switch'

export interface ApplicationDatesValue {
  nextAction: string
  followUpDate: string
  applicationDeadline: string
  offerDeadline: string
  calendar: { deadline: boolean; offer: boolean }
}

const NEXT_ACTIONS: MessageKey[] = ['na.tailor', 'na.greeting', 'na.assessment', 'na.followup', 'na.interview']

/** Next action plus the dates that matter for an application. Only known dates — nothing is guessed. */
export function ApplicationDates({ value, onChange, id }: { value: ApplicationDatesValue; onChange: (v: ApplicationDatesValue) => void; id: string }) {
  const { t } = useI18n()
  const set = <K extends keyof ApplicationDatesValue>(k: K, v: ApplicationDatesValue[K]) => onChange({ ...value, [k]: v })
  const picker = 'ml-auto bg-transparent py-2.5 text-[14px] text-ink focus:outline-none [&::-webkit-calendar-picker-indicator]:ml-1.5 [&::-webkit-calendar-picker-indicator]:opacity-40'
  const row = 'flex min-h-11 items-center gap-3 border-b border-black/[0.06] px-4 last:border-0'
  const label = 'w-28 shrink-0 text-[14px] text-ink'
  return (
    <Group title={t('ad.title')} footer={t('ad.hint')}>
      <label className={row}>
        <span className={label}>{t('ad.next')}</span>
        <input
          list={`${id}-next`}
          value={value.nextAction}
          onChange={(e) => set('nextAction', e.target.value)}
          placeholder={t('ad.nextPh')}
          className="min-w-0 flex-1 bg-transparent py-2.5 text-right text-[14px] text-ink placeholder:text-ink-3/70 focus:outline-none"
        />
        <datalist id={`${id}-next`}>
          {NEXT_ACTIONS.map((k) => (
            <option key={k} value={t(k)} />
          ))}
        </datalist>
      </label>
      <label className={row}>
        <span className={label}>{t('ad.followUp')}</span>
        <input type="date" value={value.followUpDate} onChange={(e) => set('followUpDate', e.target.value)} className={picker} />
      </label>
      <div className={row}>
        <label htmlFor={`${id}-deadline`} className={label}>
          {t('ad.deadline')}
        </label>
        <input id={`${id}-deadline`} type="date" value={value.applicationDeadline} onChange={(e) => set('applicationDeadline', e.target.value)} className={picker} />
        {value.applicationDeadline && <Switch label={t('ad.inCalendar')} checked={value.calendar.deadline} onChange={(v) => set('calendar', { ...value.calendar, deadline: v })} />}
      </div>
      <div className={row}>
        <label htmlFor={`${id}-offer`} className={label}>
          {t('ad.offer')}
        </label>
        <input id={`${id}-offer`} type="date" value={value.offerDeadline} onChange={(e) => set('offerDeadline', e.target.value)} className={picker} />
        {value.offerDeadline && <Switch label={t('ad.inCalendar')} checked={value.calendar.offer} onChange={(v) => set('calendar', { ...value.calendar, offer: v })} />}
      </div>
    </Group>
  )
}
