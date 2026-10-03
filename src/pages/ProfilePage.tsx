import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../i18n/context'
import { cn } from '../lib/format'
import { markdownToProfile, PROFILE_SECTIONS, profileToMarkdown } from '../lib/profile'
import type { Profile, ProfileSectionId } from '../types/job'
import { AnswersPanel } from '../components/career/AnswersPanel'
import { InterviewPlaybookPanel } from '../components/career/InterviewPlaybookPanel'
import { StoryBankPanel } from '../components/career/StoryBankPanel'
import { FactsPanel } from '../components/career/FactsPanel'
import { ResumeLibraryPanel } from '../components/career/ResumeLibraryPanel'
import { Button } from '../components/ui/Button'
import { Segmented } from '../components/ui/Segmented'

export type CareerTab = 'profile' | 'facts' | 'resumes' | 'answers' | 'stories' | 'interview'

interface ProfilePageProps {
  profile: Profile
  onChange: (profile: Profile) => void
  tab: CareerTab
  onTabChange: (tab: CareerTab) => void
  profileMarkdown: string
}

function AutoTextarea({ value, onChange, placeholder, id }: { value: string; onChange: (v: string) => void; placeholder: string; id: string }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.max(el.scrollHeight, 96)}px`
  }, [value])
  return (
    <textarea
      ref={ref}
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="block w-full resize-none overflow-hidden rounded-2xl bg-white px-4 py-3.5 font-sans text-[14px] leading-relaxed text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.04)] transition-shadow placeholder:text-ink-3/70 focus:shadow-[0_0_0_3px_rgba(0,113,227,0.18)] focus:outline-none"
    />
  )
}

function ProfileNotes({ profile, onChange }: Pick<ProfilePageProps, 'profile' | 'onChange'>) {
  const { t, lang, locale } = useI18n()
  const [active, setActive] = useState<ProfileSectionId>('basics')
  const fileRef = useRef<HTMLInputElement>(null)
  const filled = PROFILE_SECTIONS.filter((s) => profile[s.id].trim()).length

  // Highlight the section currently in view.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
        if (visible) setActive(visible.target.id.replace('section-', '') as ProfileSectionId)
      },
      { rootMargin: '-120px 0px -55% 0px' },
    )
    PROFILE_SECTIONS.forEach((s) => {
      const el = document.getElementById(`section-${s.id}`)
      if (el) observer.observe(el)
    })
    return () => observer.disconnect()
  }, [])

  const update = (id: ProfileSectionId, value: string) => onChange({ ...profile, [id]: value, updatedAt: Date.now() })

  const exportMarkdown = () => {
    const url = URL.createObjectURL(new Blob([profileToMarkdown(profile, lang)], { type: 'text/markdown' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: 'about-me.md' })
    a.click()
    URL.revokeObjectURL(url)
  }

  const importMarkdown = async (file: File) => {
    const next = markdownToProfile(await file.text())
    const hasContent = PROFILE_SECTIONS.some((s) => profile[s.id].trim())
    if (!hasContent || confirm(t('profile.replaceConfirm'))) onChange(next)
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-6 pb-24 sm:px-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-ink-3">
            {profile.updatedAt ? t('profile.saved', { time: new Date(profile.updatedAt).toLocaleString(locale) }) : t('profile.savedLocal')}
          </p>
          <h2 className="mt-0.5 text-[32px] leading-tight font-bold tracking-[-0.03em] text-ink">{t('profile.title')}</h2>
          <p className="mt-1.5 max-w-xl text-[14px] leading-relaxed text-ink-2">
            {t('profile.intro')}
          </p>
        </div>
        <div className="flex gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".md,.markdown,.txt"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void importMarkdown(f)
              e.target.value = ''
            }}
          />
          <Button icon="upload" onClick={() => fileRef.current?.click()}>
            {t('profile.import')}
          </Button>
          <Button icon="download" onClick={exportMarkdown} disabled={!filled}>
            {t('profile.export')}
          </Button>
        </div>
      </div>

      <div className="mt-8 grid gap-8 md:grid-cols-[200px_1fr]">
        <nav className="hidden md:block">
          <div className="sticky top-24 flex flex-col gap-0.5">
            {PROFILE_SECTIONS.map((s) => (
              <a
                key={s.id}
                href={`#section-${s.id}`}
                onClick={(e) => {
                  e.preventDefault()
                  document.getElementById(`section-${s.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }}
                className={cn(
                  'flex items-center justify-between rounded-xl px-3 py-2 text-[13.5px] transition-colors',
                  active === s.id ? 'bg-black/[0.055] font-medium text-ink' : 'text-ink-2 hover:bg-black/[0.03] hover:text-ink',
                )}
              >
                {s.label[lang]}
                {profile[s.id].trim() && <span className="size-1.5 rounded-full bg-[#8fd3a8]" />}
              </a>
            ))}
            <div className="mt-4 px-3">
              <div className="h-1 overflow-hidden rounded-full bg-black/[0.06]">
                <div className="h-full rounded-full bg-[#8fd3a8] transition-all duration-500" style={{ width: `${(filled / PROFILE_SECTIONS.length) * 100}%` }} />
              </div>
              <p className="mt-1.5 text-[11.5px] text-ink-3">
                {t('profile.progress', { n: filled, m: PROFILE_SECTIONS.length })}
              </p>
            </div>
          </div>
        </nav>

        <div className="flex flex-col gap-9">
          {PROFILE_SECTIONS.map((s) => (
            <section key={s.id} id={`section-${s.id}`} className="scroll-mt-24">
              <label htmlFor={`field-${s.id}`} className="block text-[19px] font-semibold tracking-[-0.015em] text-ink">
                {s.label[lang]}
              </label>
              <p className="mt-1 mb-3 text-[13px] leading-relaxed text-ink-3">{s.hint[lang]}</p>
              <AutoTextarea id={`field-${s.id}`} value={profile[s.id]} onChange={(v) => update(s.id, v)} placeholder={t('profile.placeholder')} />
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}

/** Career Brain: profile notes, structured Career Facts, the Résumé Library, answers and playbooks. */
export function ProfilePage({ profile, onChange, tab, onTabChange, profileMarkdown }: ProfilePageProps) {
  const { t } = useI18n()
  const tabs: Array<{ value: CareerTab; label: string }> = [
    { value: 'profile', label: t('cb.tab.profile') },
    { value: 'facts', label: t('cb.tab.facts') },
    { value: 'resumes', label: t('cb.tab.resumes') },
    { value: 'answers', label: t('cb.tab.answers') },
    { value: 'stories', label: t('cb.tab.stories') },
    { value: 'interview', label: t('cb.tab.interview') },
  ]
  return (
    <>
      <div className="mx-auto w-full max-w-5xl px-4 pt-8 sm:px-8">
        <p className="text-[13px] font-medium text-ink-3">{t('cb.eyebrow')}</p>
        <div className="mt-3 -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <Segmented label={t('cb.tabs')} value={tab} onChange={onTabChange} options={tabs} />
        </div>
      </div>
      {tab === 'profile' ? (
        <ProfileNotes profile={profile} onChange={onChange} />
      ) : (
        <div className="mx-auto w-full max-w-5xl px-4 pt-8 pb-24 sm:px-8">
          <h2 className="mb-5 text-[32px] leading-tight font-bold tracking-[-0.03em] text-ink">{tabs.find((x) => x.value === tab)?.label}</h2>
          {tab === 'facts' && <FactsPanel profileMarkdown={profileMarkdown} />}
          {tab === 'resumes' && <ResumeLibraryPanel />}
          {tab === 'answers' && <AnswersPanel />}
          {tab === 'stories' && <StoryBankPanel />}
          {tab === 'interview' && <InterviewPlaybookPanel />}
        </div>
      )}
    </>
  )
}
