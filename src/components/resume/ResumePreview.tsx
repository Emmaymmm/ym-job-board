import { useState } from 'react'
import { errorText, useI18n } from '../../i18n/context'
import { copyText } from '../../lib/api'
import { useCareer } from '../../career/context'
import { downloadDocx, downloadHtml, downloadJson, exportFileName, printResume, resumeHtml, resumeText } from '../../lib/resumeExport'
import { hasOtherLanguage, type ResumeVersion } from '../../lib/resumes'
import { Button } from '../ui/Button'
import { NavButton, Sheet } from '../ui/Sheet'

/** Export buttons. Every format comes from the same structured sections. */
export function ExportActions({ resume }: { resume: ResumeVersion }) {
  const { t } = useI18n()
  const { library } = useCareer()
  const trackName = library.tracks.find((x) => x.id === resume.trackId)?.name ?? ''
  const paired = hasOtherLanguage(resume, library.resumes)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const run = (fn: () => unknown) => {
    setError('')
    try {
      const r = fn()
      if (r instanceof Promise) r.catch((e) => setError(errorText(e, t)))
    } catch (e) {
      setError(errorText(e, t))
    }
  }
  return (
    <div>
      <p className="mb-2 text-[12px] text-ink-3">{t('ex.exporting', { name: exportFileName(resume, trackName, 'pdf', paired) })}</p>
      <div className="flex flex-wrap gap-2">
        <Button icon="doc" onClick={() => run(() => printResume(resume, trackName, paired))}>
          {t('ex.pdf')}
        </Button>
        <Button icon="download" onClick={() => run(() => downloadDocx(resume, trackName, paired))}>
          {t('ex.docx')}
        </Button>
        <Button variant="ghost" icon="download" onClick={() => run(() => downloadHtml(resume, trackName, paired))}>
          {t('ex.html')}
        </Button>
        <Button variant="ghost" icon="download" onClick={() => run(() => downloadJson(resume, trackName, paired))}>
          {t('ex.json')}
        </Button>
        <Button
          variant="ghost"
          icon={copied ? 'check' : 'copy'}
          onClick={async () => {
            if (await copyText(resumeText(resume))) {
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            }
          }}
        >
          {copied ? t('fit.copied') : t('ex.copy')}
        </Button>
      </div>
      {error && <p className="mt-2 text-[12.5px] text-[#a2524b]">{error}</p>}
    </div>
  )
}

/** Paper preview, rendered from the exact HTML used for printing. Full-screen on phones. */
export function ResumePreview({ resume, onClose }: { resume: ResumeVersion; onClose: () => void }) {
  const { t } = useI18n()
  return (
    <Sheet
      onClose={onClose}
      labelledBy="preview-title"
      className="sm:max-w-[880px]"
      nav={[
        <span key="l" />,
        <h2 key="c" id="preview-title" className="max-w-[50vw] truncate text-[15px] font-semibold text-ink">
          {resume.name || t('re.preview')}
        </h2>,
        <NavButton key="r" strong onClick={onClose}>
          {t('modal.done')}
        </NavButton>,
      ]}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-4 pb-6 sm:px-5">
        <ExportActions resume={resume} />
        <iframe
          title={t('re.preview')}
          srcDoc={resumeHtml(resume)}
          className="h-[70dvh] w-full rounded-xl bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.06),0_8px_30px_-12px_rgba(0,0,0,0.15)]"
        />
      </div>
    </Sheet>
  )
}
