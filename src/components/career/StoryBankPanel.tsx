import { useState } from 'react'
import { useCareer } from '../../career/context'
import { useI18n } from '../../i18n/context'
import { useInterviews } from '../../interview/context'
import { deepDiveCount, DEEP_DIVE_STEPS, storyUpdateAvailable } from '../../lib/stories'
import { StorySheet } from '../interview/StorySheet'
import { Chip, Empty } from '../interview/ui'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'

/** Career Brain → Story Bank: the one place stories live; interviews only reference them. */
export function StoryBankPanel() {
  const { t } = useI18n()
  const { facts } = useCareer()
  const { stories, interviews } = useInterviews()
  const [open, setOpen] = useState<{ id: string | null } | null>(null)
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-[13px] leading-relaxed text-ink-2">{t('sb.intro')}</p>
        <Button variant="primary" icon="plus" onClick={() => setOpen({ id: null })}>
          {t('sb.new')}
        </Button>
      </div>
      {stories.length === 0 ? (
        <Empty>{t('sb.empty')}</Empty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {stories.map((s) => {
            const update = s.versions.some((v) => storyUpdateAvailable(s, v, facts))
            const used = interviews.filter((i) => i.storyIds.includes(s.id)).length
            const langs = [...new Set(s.versions.filter((v) => v.text.trim()).map((v) => v.language.toUpperCase()))]
            return (
              <button key={s.id} type="button" onClick={() => setOpen({ id: s.id })} className="min-w-0 rounded-2xl bg-white p-4 text-left shadow-[0_0_0_1px_rgba(0,0,0,0.04)] transition-shadow hover:shadow-[0_8px_24px_-6px_rgba(0,0,0,0.08)]">
                <div className="flex items-start gap-2">
                  <p className="min-w-0 flex-1 text-[15px] font-semibold break-words text-ink">{s.title}</p>
                  <Icon name="chevronRight" className="mt-1 size-4 shrink-0 text-ink-3" />
                </div>
                {s.summary && <p className="mt-0.5 line-clamp-2 text-[13px] text-ink-2">{s.summary}</p>}
                {s.tags.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {s.tags.slice(0, 4).map((x) => (
                      <Chip key={x}>{x}</Chip>
                    ))}
                  </div>
                )}
                <p className="mt-2 text-[12px] text-ink-3">
                  {[
                    t('sb.factsN', { n: s.factIds.length }),
                    t('st2.deepDive', { n: deepDiveCount(s), m: DEEP_DIVE_STEPS.length }),
                    langs.length ? t('sb.versionsN', { n: s.versions.filter((v) => v.text.trim()).length, langs: langs.join('/') }) : t('sb.noVersions'),
                    used ? t('sb.usedIn', { n: used }) : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {update && <p className="mt-1 text-[12px] font-medium text-ink">{t('sb.updateAvailable')}</p>}
              </button>
            )
          })}
        </div>
      )}
      {open && <StorySheet key={open.id ?? 'new'} storyId={open.id} onClose={() => setOpen(null)} />}
      <p className="text-[12px] text-ink-3">{t('sb.sharedFacts')}</p>
    </div>
  )
}
