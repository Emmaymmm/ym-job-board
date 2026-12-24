import { useSyncExternalStore } from 'react'
import { getStatus, readConfig, subscribeStatus } from '../cloud/sync'
import { useI18n } from '../i18n/context'
import { Button } from './ui/Button'
import { Icon } from './ui/Icon'

/** An iPhone home-screen app keeps its own storage, separate from Safari's. */
const standalone = () => (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches

/**
 * A new phone or browser starts empty: data lives per browser until cloud sync is set up.
 * Says so on the dashboard and leads to Settings → Cloud Sync.
 */
export function EmptyDevice({ empty, onOpenCloud }: { empty: boolean; onOpenCloud: () => void }) {
  const { t } = useI18n()
  useSyncExternalStore(subscribeStatus, getStatus)
  if (!empty || readConfig()) return null
  return (
    <section className="px-4 pb-6 sm:px-8">
      <div className="flex flex-col gap-3 rounded-2xl bg-[#0071e3]/[0.06] p-4 shadow-[0_0_0_1px_rgba(0,113,227,0.15)] sm:flex-row sm:items-center">
        <Icon name="database" className="size-5 shrink-0 text-[#0071e3]" />
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold text-ink">{t('ed.title')}</p>
          <p className="mt-0.5 text-[13px] leading-relaxed text-ink-2">{t('ed.body')}</p>
          {standalone() && <p className="mt-1 text-[12.5px] leading-relaxed text-ink-3">{t('ed.standalone')}</p>}
        </div>
        <Button variant="primary" onClick={onOpenCloud} className="self-start sm:self-auto">
          {t('ed.action')}
        </Button>
      </div>
    </section>
  )
}
