import { useState } from 'react'
import { useCalendar } from '../calendar/context'
import { errorText, useI18n } from '../i18n/context'
import { downloadICS } from '../lib/ics'
import { MARKETS } from '../lib/markets'
import { useMarket } from '../market/context'
import { Button } from './ui/Button'
import { Icon } from './ui/Icon'
import { Group } from './ui/Sheet'
import { Switch } from './ui/Switch'

/** Settings → Calendar: Google Calendar connection, and .ics export for Apple Calendar. */
export function CalendarSection() {
  const { t, lang } = useI18n()
  const { market } = useMarket()
  const { settings, updateSettings, connectGoogle, disconnectGoogle, calendars, refreshCalendars, events } = useCalendar()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const connected = !!settings.account
  const marketEvents = events.filter((e) => e.market === market)

  // Called straight from the click so Google's sign-in popup isn't blocked.
  const run = (action: () => Promise<void>) => {
    setBusy(true)
    setError('')
    action()
      .catch((e) => setError(errorText(e, t)))
      .finally(() => setBusy(false))
  }

  const choices = calendars.length ? calendars : connected ? [{ id: settings.calendarId, summary: settings.calendarName || settings.calendarId, primary: false }] : []

  return (
    <>
      <Group title={t('calset.title')} footer={t('calset.footer')}>
        <div className="flex min-h-14 items-center gap-3.5 border-b border-black/[0.06] px-4 py-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-[#f5f5f7] text-ink-2">
            <Icon name="calendar" className="size-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] text-ink">Google Calendar</span>
            <span className="block truncate text-[12px] text-ink-3">{connected ? t('calset.connected', { account: settings.account }) : t('event.connectHint')}</span>
          </span>
          {connected ? (
            <Button variant="ghost" className="h-8 px-3" onClick={disconnectGoogle}>
              {t('calset.disconnect')}
            </Button>
          ) : (
            <Button variant="primary" className="h-8 px-3" loading={busy} disabled={!settings.clientId.trim()} onClick={() => run(connectGoogle)}>
              {t('calset.connect')}
            </Button>
          )}
        </div>
        {connected && (
          <>
            <div className="flex min-h-12 items-center gap-3 border-b border-black/[0.06] px-4">
              <label htmlFor="google-calendar" className="flex-1 text-[14px] text-ink">
                {t('calset.default')}
              </label>
              {calendars.length === 0 && (
                <button type="button" onClick={() => run(refreshCalendars)} className="text-[12.5px] font-medium text-[#0071e3]">
                  {t('calset.reload')}
                </button>
              )}
              <select
                id="google-calendar"
                value={settings.calendarId}
                onChange={(e) => updateSettings({ calendarId: e.target.value, calendarName: choices.find((c) => c.id === e.target.value)?.summary ?? '' })}
                className="max-w-[55%] truncate bg-transparent py-2.5 text-right text-[14px] text-ink focus:outline-none"
              >
                {choices.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.summary}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex min-h-12 items-center gap-3 border-b border-black/[0.06] px-4">
              <span className="flex-1 text-[14px] text-ink">{t('calset.autoSync')}</span>
              <Switch label={t('calset.autoSync')} checked={settings.autoSync} onChange={(autoSync) => updateSettings({ autoSync })} />
            </div>
          </>
        )}
        <div className="px-4 py-3">
          <label htmlFor="google-client-id" className="block text-[12px] font-medium text-ink-3">
            {t('calset.clientId')}
          </label>
          <input
            id="google-client-id"
            value={settings.clientId}
            onChange={(e) => updateSettings({ clientId: e.target.value.trim() })}
            placeholder="1234567890-abc.apps.googleusercontent.com"
            autoCapitalize="off"
            spellCheck={false}
            className="mt-1 w-full bg-transparent font-mono text-[12.5px] text-ink placeholder:text-ink-3/60 focus:outline-none"
          />
          <p className="mt-2 text-[12px] leading-relaxed text-ink-3">{t('calset.setup', { origin: location.origin })}</p>
        </div>
      </Group>
      {error && <p className="-mt-3 px-4 text-[13px] text-[#a2524b]">{error}</p>}

      <Group title={t('calset.apple')} footer={t('calset.appleFooter')}>
        <button
          type="button"
          disabled={!marketEvents.length}
          onClick={() => downloadICS(marketEvents, lang, `ym-job-board-${market}.ics`)}
          className="flex min-h-14 w-full items-center gap-3.5 px-4 py-2.5 text-left transition-colors hover:bg-black/[0.025] disabled:opacity-50"
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-[#f5f5f7] text-ink-2">
            <Icon name="download" className="size-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] text-ink">{t('calset.exportAll')}</span>
            <span className="block text-[12px] text-ink-3">{t('calset.exportDetail', { n: marketEvents.length, market: MARKETS[market].label[lang] })}</span>
          </span>
        </button>
      </Group>
    </>
  )
}
