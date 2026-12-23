import { forwardRef, useState } from 'react'
import { useI18n } from '../i18n/context'
import { Icon } from './ui/Icon'
import { Segmented } from './ui/Segmented'

export type Page = 'board' | 'discover' | 'calendar' | 'profile' | 'studio' | 'goals' | 'interviews' | 'interview' | 'forge' | 'resumes'

interface HeaderProps {
  page: Page
  onPageChange: (page: Page) => void
  inboxCount: number
  query: string
  onQueryChange: (q: string) => void
  onAdd: () => void
  onOpenData: () => void
}

export const Header = forwardRef<HTMLInputElement, HeaderProps>(function Header(
  { page, onPageChange, inboxCount, query, onQueryChange, onAdd, onOpenData },
  searchRef,
) {
  const { t, lang, setLang } = useI18n()
  // Opened as an installed app there is no address bar, so offer the page's link here.
  const [installed] = useState(() => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true)
  const [copied, setCopied] = useState(false)
  const copyLink = () => {
    void navigator.clipboard?.writeText(location.href).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }
  const pages = [
    { value: 'board', label: t('nav.board'), icon: 'board' },
    { value: 'discover', label: t('nav.discover'), icon: 'sparkles', badge: inboxCount },
    { value: 'resumes', label: t('nav.resume'), icon: 'doc' },
    { value: 'calendar', label: t('nav.calendar'), icon: 'calendar' },
    { value: 'profile', label: t('nav.profile'), icon: 'person' },
  ] as const
  return (
    <header className="sticky top-0 z-30 border-b border-black/[0.05] bg-[#f5f5f7]/75 backdrop-blur-xl backdrop-saturate-150">
      <div className="flex h-16 items-center gap-2 px-4 sm:gap-3 sm:px-8">
        <div className="flex flex-1 items-center gap-2.5">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-7" />
          <h1 className="text-[17px] font-semibold tracking-[-0.02em] text-ink max-xl:hidden">YM Job Board</h1>
        </div>

        <div className="max-md:hidden">
          <Segmented label={t('nav.pages')} value={page === 'forge' ? 'resumes' : page} onChange={onPageChange} options={pages} />
        </div>

        <div className="flex flex-1 items-center justify-end gap-2">
          {page === 'board' && (
            <label className="relative hidden xl:block">
              <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" />
              <input
                ref={searchRef}
                type="search"
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && (onQueryChange(''), e.currentTarget.blur())}
                placeholder={t('header.search')}
                aria-label={t('header.searchLabel')}
                className="h-9 w-52 rounded-xl bg-black/[0.05] pr-10 pl-9 text-[13px] text-ink transition-all duration-300 placeholder:text-ink-3 focus:w-64 focus:bg-white focus:shadow-[0_0_0_3px_rgba(0,113,227,0.18)] focus:outline-none"
              />
              <kbd className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md border border-black/[0.08] px-1.5 text-[10.5px] font-medium text-ink-3">
                /
              </kbd>
            </label>
          )}
          {installed && (
            <button
              type="button"
              onClick={copyLink}
              title={t('header.copyLink')}
              aria-label={t('header.copyLink')}
              className="grid size-9 place-items-center rounded-full text-ink-2 transition-all duration-200 hover:bg-black/[0.05] hover:text-ink"
            >
              <Icon name={copied ? 'check' : 'link'} className="size-[18px]" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')}
            title={t('header.switchLang')}
            aria-label={t('header.switchLang')}
            className="grid h-9 min-w-9 place-items-center rounded-full px-2 text-[13px] font-semibold text-ink-2 transition-all duration-200 hover:bg-black/[0.05] hover:text-ink"
          >
            {lang === 'zh' ? 'EN' : '中'}
          </button>
          <button
            type="button"
            onClick={onOpenData}
            title={t('header.settings')}
            aria-label={t('header.settings')}
            className="grid size-9 place-items-center rounded-full text-ink-2 transition-all duration-200 hover:bg-black/[0.05] hover:text-ink"
          >
            <Icon name="database" className="size-[18px]" />
          </button>
          <button
            type="button"
            onClick={onAdd}
            title={t('header.newTitle')}
            className="flex h-9 items-center gap-1.5 rounded-full bg-ink px-3 text-[13px] font-medium text-white shadow-sm shadow-black/10 transition-all duration-300 hover:-translate-y-px hover:bg-black hover:shadow-md active:translate-y-0 active:scale-[0.98] sm:px-4"
          >
            <Icon name="plus" className="size-4" strokeWidth={2} />
            <span className="max-sm:hidden">{t('header.new')}</span>
          </button>
        </div>
      </div>

      {/* Page tabs get their own row below md, where one row can't hold everything. */}
      <div className="px-4 pb-2.5 sm:px-8 md:hidden">
        <Segmented full label={t('nav.pages')} value={page === 'forge' ? 'resumes' : page} onChange={onPageChange} options={pages} />
      </div>

      {page === 'board' && (
        <div className="px-4 pb-3 sm:px-8 xl:hidden">
          <label className="relative block">
            <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" />
            <input
              type="search"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder={t('header.search')}
              aria-label={t('header.searchLabel')}
              className="h-9 w-full rounded-xl bg-black/[0.05] pr-3 pl-9 text-[14px] text-ink placeholder:text-ink-3 focus:bg-white focus:outline-none"
            />
          </label>
        </div>
      )}
    </header>
  )
})
