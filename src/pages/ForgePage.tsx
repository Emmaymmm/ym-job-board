import { useEffect, useRef, useState } from 'react'
import { useCareer } from '../career/context'
import { Icon } from '../components/ui/Icon'
import { useI18n } from '../i18n/context'
import { forgeUrl, toForgeDoc, type ForgeDoc } from '../lib/forge'
import type { Job } from '../types/job'

type Status = 'loading' | 'ready' | 'saved' | 'error'

/**
 * The A4 résumé editor (Resume Forge) for one library résumé, full width.
 * Opening it loads the résumé (Forge's saved copy if there is one) plus the
 * linked application's JD; every change Forge reports is saved back to the résumé.
 */
export function ForgePage({ resumeId, jobs, jobId, onBack }: { resumeId: string; jobs: Job[]; jobId: string; onBack: () => void }) {
  const { t, lang } = useI18n()
  const { library, setLibrary } = useCareer()
  const resume = library.resumes.find((r) => r.id === resumeId)
  const job = jobs.find((j) => j.id === (jobId || resume?.applicationId))
  const jd = job?.jd ?? ''
  const frame = useRef<HTMLIFrameElement>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  // What to send once Forge is ready, taken when the page opens (not on every library change).
  // A tailored copy without its own A4 copy yet: its tailored text in its base's A4 layout.
  const like = resume?.kind === 'tailored' ? library.resumes.find((r) => r.id === resume.baseResumeId)?.forge : undefined
  const [first] = useState(() => (resume ? { doc: resume.forge ?? toForgeDoc(resume, like), jd, name: resume.name } : null))
  const initial = useRef<{ doc: ForgeDoc; jd: string; name: string } | null>(first)

  useEffect(() => {
    const origin = location.origin
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || e.origin !== origin) return
      const m = e.data as { type?: string; ok?: boolean; error?: string; resume?: ForgeDoc }
      if (m.type === 'rf:ready' && initial.current) {
        const { doc, jd: targetJd, name } = initial.current
        frame.current?.contentWindow?.postMessage({ type: 'rf:load', requestId: 'load', resume: doc, name, ...(targetJd ? { jd: targetJd } : {}) }, origin)
      } else if (m.type === 'rf:result' && !m.ok) {
        setStatus('error')
        setError(m.error ?? '')
      } else if (m.type === 'rf:result' && m.ok) {
        setStatus((s) => (s === 'loading' ? 'ready' : s))
      } else if (m.type === 'rf:change' && m.resume) {
        const doc = m.resume
        setLibrary((l) => ({ ...l, resumes: l.resumes.map((r) => (r.id === resumeId ? { ...r, forge: doc, forgeUpdatedAt: Date.now() } : r)) }))
        setStatus('saved')
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [resumeId, setLibrary])

  if (!resume) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 pt-6 sm:px-8">
        <BackButton onBack={onBack} label={t('forge.back')} />
        <p className="mt-6 text-[14px] text-ink-2">{t('forge.missing')}</p>
      </div>
    )
  }

  /** Throw away the A4 copy and start again from the library résumé's current text. */
  const restart = () => {
    if (!confirm(t('forge.restartConfirm'))) return
    setLibrary((l) => ({ ...l, resumes: l.resumes.map((r) => (r.id === resumeId ? { ...r, forge: undefined, forgeUpdatedAt: undefined } : r)) }))
    initial.current = { doc: toForgeDoc(resume, like), jd, name: resume.name }
    setStatus('loading')
    setReloadKey((k) => k + 1)
  }

  const statusText = status === 'loading' ? t('forge.loading') : status === 'error' ? t('forge.error', { error }) : status === 'saved' ? t('forge.saved') : t('forge.ready')

  return (
    <div className="flex flex-1 flex-col px-4 pt-4 pb-4 sm:px-8">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pb-3">
        <BackButton onBack={onBack} label={t('forge.back')} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[17px] font-semibold tracking-[-0.01em] text-ink">{resume.name || t('rl.untitled')}</h2>
          <p className="truncate text-[12px] text-ink-3">
            {[resume.language === 'zh' ? t('d.lang.zh') : t('d.lang.en'), job && t('forge.jdFrom', { job: `${job.company} — ${job.role}` }), statusText].filter(Boolean).join(' · ')}
          </p>
        </div>
        {resume.forge && (
          <button type="button" onClick={restart} className="text-[12.5px] font-medium text-ink-3 hover:text-ink">
            {t('forge.restart')}
          </button>
        )}
      </div>
      <iframe
        key={reloadKey}
        ref={frame}
        src={forgeUrl(location.origin)}
        title={t('forge.title')}
        lang={lang}
        allow="clipboard-write"
        className="min-h-[640px] w-full flex-1 rounded-2xl border border-black/[0.06] bg-[#f2f2f7]"
        style={{ height: 'calc(100dvh - 170px)' }}
      />
      <p className="pt-2 text-[11.5px] text-ink-3">{t('forge.note')}</p>
    </div>
  )
}

function BackButton({ onBack, label }: { onBack: () => void; label: string }) {
  return (
    <button type="button" onClick={onBack} className="flex items-center gap-1 text-[13px] font-medium text-ink-2 hover:text-ink">
      <Icon name="chevronLeft" className="size-4" />
      {label}
    </button>
  )
}
