import { useState } from 'react'
import { useCareer } from '../../career/context'
import { useI18n } from '../../i18n/context'
import { RESUME_TEMPLATES, resumeStatus, type ResumeVersion } from '../../lib/resumes'
import { Button } from '../ui/Button'
import { Segmented } from '../ui/Segmented'
import { NavButton, Sheet } from '../ui/Sheet'
import { ResumeEditor } from './ResumeEditor'
import { ResumePreview } from './ResumePreview'
import { ResumeStatusTag } from './StateTag'
import { openForge } from '../../lib/forge'

/** Full-screen editor for one résumé from the library. Changes save as you go. */
export function ResumeSheet({ resumeId, onClose }: { resumeId: string; onClose: () => void }) {
  const { t } = useI18n()
  const { library, setLibrary, facts } = useCareer()
  const [preview, setPreview] = useState(false)
  const resume = library.resumes.find((r) => r.id === resumeId)
  if (!resume) return null
  const track = library.tracks.find((x) => x.id === resume.trackId)
  const onChange = (fn: (r: ResumeVersion) => ResumeVersion) => setLibrary((l) => ({ ...l, resumes: l.resumes.map((r) => (r.id === resumeId ? fn(r) : r)) }))

  return (
    <Sheet
      onClose={onClose}
      labelledBy="resume-sheet-title"
      className="sm:max-w-[820px]"
      nav={[
        <span key="l" />,
        <span key="c" className="text-[13px] text-ink-3">
          {track?.name} · {resume.language === 'zh' ? t('d.lang.zh') : t('d.lang.en')} · {t('rl.version', { n: resume.version })}
        </span>,
        <NavButton key="r" strong onClick={onClose}>
          {t('modal.done')}
        </NavButton>,
      ]}
    >
      <div className="flex flex-col gap-5 overflow-y-auto px-4 pt-4 pb-8 sm:px-5">
        <div className="flex flex-wrap items-center gap-3">
          <input
            id="resume-sheet-title"
            value={resume.name}
            onChange={(e) => onChange((r) => ({ ...r, name: e.target.value }))}
            placeholder={t('rl.untitled')}
            className="min-w-0 flex-1 bg-transparent text-[20px] font-bold tracking-[-0.02em] text-ink focus:outline-none"
          />
          <ResumeStatusTag status={resumeStatus(resume, facts)} />
          <Segmented
            size="sm"
            label={t('re.template')}
            value={resume.template}
            onChange={(template) => onChange((r) => ({ ...r, template, updatedAt: Date.now() }))}
            options={RESUME_TEMPLATES.map((v) => ({ value: v, label: t(`re.template.${v}`) }))}
          />
          <Button icon="doc" onClick={() => setPreview(true)}>
            {t('re.preview')}
          </Button>
          <Button variant="primary" icon="doc" title={t('forge.openHint')} onClick={() => openForge(resume.id, resume.applicationId)}>
            {t('forge.open')}
          </Button>
        </div>
        <ResumeEditor resume={resume} onChange={onChange} context={resume.name} />
      </div>
      {preview && <ResumePreview resume={resume} onClose={() => setPreview(false)} />}
    </Sheet>
  )
}
