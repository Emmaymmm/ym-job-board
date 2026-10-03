// Résumé export service. Every format takes the same ResumeVersion object —
// the one the user is looking at — so a tailored copy can never be swapped for
// its base. Chinese and English get their own typography; wording is never
// translated or changed during export.
import { CodedError } from './errors'
import { ENTRY_SECTIONS, sectionsToText, type ResumeLang, type ResumeSections, type ResumeVersion } from './resumes'

const HEADINGS: Record<ResumeLang, Record<'summary' | 'experience' | 'projects' | 'education' | 'skills', string>> = {
  en: { summary: 'Summary', experience: 'Experience', projects: 'Projects', education: 'Education', skills: 'Skills' },
  zh: { summary: '个人总结', experience: '工作经历', projects: '项目经历', education: '教育背景', skills: '专业技能' },
}

const clean = (s: string) => s.replace(/\s+/g, ' ').trim()
const units = (list: ResumeSections['skills']) => list.map((u) => clean(u.text)).filter(Boolean)
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * Readable, safe file names:
 *   tailored → Name_Company_Track_EN   base → Name_Track_Resume_EN
 */
export function exportFileName(resume: ResumeVersion, trackName: string, ext: string): string {
  const part = (s: string) =>
    s
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .replace(/[\s—–·|,]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '')
  const company = resume.kind === 'tailored' ? resume.name.split(' — ')[0] : ''
  const pieces = resume.kind === 'tailored' ? [resume.sections.name, company, trackName] : [resume.sections.name, trackName, 'Resume']
  const base = [...pieces.map(part), resume.language.toUpperCase()].filter(Boolean).join('_')
  return `${base || 'Resume'}.${ext}`
}

export const resumeText = (r: ResumeVersion) => sectionsToText(r.sections, r.language)

/** Self-contained, print-ready A4 HTML. Only the résumé — no app UI. */
export function resumeHtml(r: ResumeVersion): string {
  const s = r.sections
  const lang = r.language
  const h = HEADINGS[lang]
  const zh = lang === 'zh'
  const entry = (e: ResumeSections['experience'][number]) => {
    const bullets = units(e.units)
    const head = [e.heading, e.subheading, e.dates].some((x) => x.trim())
    return `
    <div class="entry">
      ${head ? `<div class="row"><span class="what"><strong>${esc(clean(e.heading))}</strong>${e.subheading.trim() ? `<span class="sub">${esc(clean(e.subheading))}</span>` : ''}</span><span class="dates">${esc(clean(e.dates))}</span></div>` : ''}
      ${bullets.length ? `<ul>${bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}
    </div>`
  }
  const sections = [
    clean(s.summary.text) && `<section><h2>${h.summary}</h2><p>${esc(clean(s.summary.text))}</p></section>`,
    ...ENTRY_SECTIONS.map((k) => s[k].length && `<section><h2>${h[k]}</h2>${s[k].map(entry).join('')}</section>`),
    units(s.skills).length && `<section><h2>${h.skills}</h2>${units(s.skills).map((u) => `<p class="skill">${esc(u)}</p>`).join('')}</section>`,
  ].filter(Boolean)
  return `<!doctype html>
<html lang="${zh ? 'zh-CN' : 'en'}"><head><meta charset="utf-8"><title>${esc(r.name)}</title>
<style>
  @page { size: A4; margin: 16mm 17mm 17mm; }
  * { box-sizing: border-box; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; background: #fff; color: #1d1d1f;
    font: ${zh ? '10.5pt/1.65' : '10.5pt/1.45'} ${zh ? '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif' : '-apple-system, "Helvetica Neue", Calibri, Arial, sans-serif'}; }
  .page { max-width: 176mm; margin: 0 auto; padding: 14mm 0; }
  h1 { margin: 0; font-size: ${zh ? '19pt' : '20pt'}; font-weight: 700; letter-spacing: ${zh ? '0.08em' : '-0.01em'}; }
  .contact { margin-top: 3pt; color: #555; font-size: 9.5pt; }
  section { margin-top: 11pt; }
  h2 { margin: 0 0 5pt; padding-bottom: 2.5pt; border-bottom: 0.6pt solid #b8b8b8; font-size: 11pt; font-weight: 700;
    ${zh ? 'letter-spacing: 0.06em;' : 'text-transform: uppercase; letter-spacing: 0.06em;'} break-after: avoid; page-break-after: avoid; }
  .entry { margin-bottom: 6pt; }
  .row { display: flex; gap: 8pt; align-items: baseline; break-after: avoid; page-break-after: avoid; }
  .what { flex: 1; min-width: 0; }
  .sub { margin-left: 6pt; color: #444; ${zh ? '' : 'font-style: italic;'} }
  .dates { color: #666; font-size: 9.5pt; white-space: nowrap; }
  ul { margin: 2pt 0 0; padding-left: 13pt; }
  li { margin: 1.5pt 0; break-inside: avoid; page-break-inside: avoid; }
  p { margin: 2pt 0; orphans: 2; widows: 2; }
  @media screen { body { background: #f5f5f7; } .page { background: #fff; padding: 16mm 17mm; margin: 0 auto; } }
  @media print { .page { padding: 0; max-width: none; } }
</style></head>
<body><div class="page">
  ${clean(s.name) ? `<h1>${esc(clean(s.name))}</h1>` : ''}
  ${clean(s.contact) ? `<div class="contact">${esc(clean(s.contact))}</div>` : ''}
  ${sections.join('\n')}
</div></body></html>`
}

function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function downloadHtml(r: ResumeVersion, trackName: string) {
  download(exportFileName(r, trackName, 'html'), new Blob([resumeHtml(r)], { type: 'text/html;charset=utf-8' }))
}

/** Opens the print-ready page in its own window (no app UI); "Save as PDF" makes the PDF. Call from a click. */
export function printResume(r: ResumeVersion) {
  const w = window.open('', '_blank')
  if (!w) throw new CodedError('export_failed')
  w.document.open()
  w.document.write(resumeHtml(r))
  w.document.close()
  w.focus()
  setTimeout(() => w.print(), 300)
}

// --- DOCX ---------------------------------------------------------------------

/** A4 in twentieths of a point. */
const A4 = { width: 11906, height: 16838 }
const MARGIN = { top: 964, bottom: 964, left: 1020, right: 1020 } // ≈ 1.7 / 1.8 cm
const CONTENT_WIDTH = A4.width - MARGIN.left - MARGIN.right

export async function buildDocx(r: ResumeVersion): Promise<Blob> {
  const { AlignmentType, BorderStyle, Document, LevelFormat, Packer, Paragraph, TabStopType, TextRun } = await import('docx')
  const s = r.sections
  const zh = r.language === 'zh'
  const h = HEADINGS[r.language]
  // Chinese: CJK font for East Asian text, Arial for Latin; English: Calibri throughout.
  const font = zh ? { ascii: 'Arial', hAnsi: 'Arial', eastAsia: 'Microsoft YaHei', cs: 'Arial' } : { ascii: 'Calibri', hAnsi: 'Calibri', eastAsia: 'Calibri', cs: 'Calibri' }
  const language = zh ? { value: 'en-US', eastAsia: 'zh-CN' } : { value: 'en-US' }
  const line = zh ? 300 : 264 // 1.25 / 1.1 line spacing
  const run = (text: string, o: { bold?: boolean; italics?: boolean; size?: number; color?: string; spacing?: number } = {}) =>
    new TextRun({ text, font, language, size: o.size ?? 21, bold: o.bold, italics: o.italics, color: o.color, characterSpacing: o.spacing })

  const heading = (text: string) =>
    new Paragraph({
      keepNext: true,
      spacing: { before: 200, after: 80, line: 240 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'A6A6A6', space: 2 } },
      children: [run(zh ? text : text.toUpperCase(), { bold: true, size: 22, spacing: zh ? 20 : 16 })],
    })

  const children: InstanceType<typeof Paragraph>[] = []
  if (clean(s.name)) children.push(new Paragraph({ spacing: { after: 40, line: 240 }, children: [run(clean(s.name), { bold: true, size: zh ? 38 : 40, spacing: zh ? 30 : 0 })] }))
  if (clean(s.contact)) children.push(new Paragraph({ spacing: { after: 100, line: 240 }, children: [run(clean(s.contact), { size: 19, color: '555555' })] }))

  if (clean(s.summary.text)) children.push(heading(h.summary), new Paragraph({ spacing: { after: 40, line }, children: [run(clean(s.summary.text))] }))

  for (const k of ENTRY_SECTIONS) {
    const entries = s[k].filter((e) => [e.heading, e.subheading, e.dates].some((x) => x.trim()) || units(e.units).length)
    if (!entries.length) continue
    children.push(heading(h[k]))
    entries.forEach((e, i) => {
      const bullets = units(e.units)
      if (clean(e.heading) || clean(e.dates)) {
        children.push(
          new Paragraph({
            keepNext: true,
            tabStops: [{ type: TabStopType.RIGHT, position: CONTENT_WIDTH }],
            spacing: { before: i === 0 ? 0 : 120, after: clean(e.subheading) ? 0 : 30, line: 240 },
            children: [run(clean(e.heading), { bold: true }), ...(clean(e.dates) ? [run(`\t${clean(e.dates)}`, { size: 19, color: '595959' })] : [])],
          }),
        )
      }
      if (clean(e.subheading)) {
        children.push(new Paragraph({ keepNext: bullets.length > 0, spacing: { after: 30, line: 240 }, children: [run(clean(e.subheading), { italics: !zh, color: '404040' })] }))
      }
      bullets.forEach((b, j) =>
        children.push(
          new Paragraph({
            numbering: { reference: 'resume-bullets', level: 0 },
            keepLines: true,
            // Keep the first bullet with the entry header.
            keepNext: j === 0 && bullets.length > 1,
            spacing: { after: 30, line },
            children: [run(b)],
          }),
        ),
      )
    })
  }

  const skills = units(s.skills)
  if (skills.length) {
    children.push(heading(h.skills))
    for (const skill of skills) {
      const m = /^([^:：]{1,24})([:：])\s*(.+)$/.exec(skill)
      children.push(new Paragraph({ spacing: { after: 30, line }, children: m ? [run(`${m[1]}${m[2]}${m[2] === ':' ? ' ' : ''}`, { bold: true }), run(m[3])] : [run(skill)] }))
    }
  }

  const doc = new Document({
    creator: 'YM Job Board',
    title: r.name,
    styles: { default: { document: { run: { font, size: 21 }, paragraph: { spacing: { line } } } } },
    numbering: {
      config: [
        {
          reference: 'resume-bullets',
          levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 284, hanging: 220 } } } }],
        },
      ],
    },
    sections: [{ properties: { page: { size: A4, margin: MARGIN } }, children }],
  })
  return Packer.toBlob(doc)
}

export async function downloadDocx(r: ResumeVersion, trackName: string) {
  try {
    download(exportFileName(r, trackName, 'docx'), await buildDocx(r))
  } catch (e) {
    if (e instanceof CodedError) throw e
    throw new CodedError('export_failed', e instanceof Error ? e.message : undefined)
  }
}
