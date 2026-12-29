// Résumé export service. Every format takes the same ResumeVersion object —
// the one the user is looking at — so a tailored copy can never be swapped for
// its base. Chinese and English get their own typography; wording is never
// translated or changed during export.
import { CodedError } from './errors'
import { contactLines, resumeToFile, sectionOrder, sectionsToText, sectionTitle, type ResumeEntry, type ResumeSections, type ResumeVersion, type SectionKey } from './resumes'

/** Bold marks (**…**) are left out: for names, headings, dates and contact rows. */
const clean = (s: string) => stripBold(s).replace(/\s+/g, ' ').trim()
/** Spacing tidied, bold marks kept: for bullet and summary text, which `rich` / `boldParts` render. */
const tidy = (s: string) => s.replace(/\s+/g, ' ').trim()
const units = (list: ResumeSections['skills']) => list.map((u) => tidy(u.text)).filter((t) => stripBold(t).trim())
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// Web addresses (portfolio, LinkedIn, GitHub…) become clickable links in exports. E-mail addresses stay
// plain text, as Singapore résumé guidance asks. Trailing punctuation is not part of the link.
const URL_RE = /(?<![@\w./-])((?:https?:\/\/)?(?:www\.)?(?:[a-z0-9-]+\.)+(?:com|net|org|io|me|dev|app|site|ai|co|sg|my|cn|hk|uk|xyz|page|info|design|link|tech)(?:\/[^\s|,;，；、）)]*)?)(?![\w@-])/gi

/** Text split into plain pieces and links: [{ text, href? }]. */
export function linkParts(text: string): { text: string; href?: string }[] {
  const out: { text: string; href?: string }[] = []
  let last = 0
  for (const m of text.matchAll(URL_RE)) {
    let url = m[1]
    const trail = /[.。:：!！?？'"’”]+$/.exec(url)?.[0] ?? ''
    url = url.slice(0, url.length - trail.length)
    const at = m.index!
    if (at > last) out.push({ text: text.slice(last, at) })
    out.push({ text: url, href: /^https?:\/\//i.test(url) ? url : `https://${url}` })
    last = at + url.length
  }
  if (last < text.length) out.push({ text: text.slice(last) })
  return out
}

/** Escaped HTML with every web address as a blue, underlined link. */
const linked = (text: string) => linkParts(text).map((p) => (p.href ? `<a href="${esc(p.href)}">${esc(p.text)}</a>` : esc(p.text))).join('')

export const hasBold = (text: string) => text.includes('**')
export const stripBold = (text: string) => text.replace(/\*\*/g, '')

/**
 * "**Brand research:** fed **10+** proposals" → [{ text: 'Brand research:', bold: true }, { text: ' fed ' }, …].
 * The A4 editor and tailoring mark bold with **; a lone ** with no partner is dropped. Empty pieces are left out.
 */
export function boldParts(text: string): { text: string; bold?: boolean }[] {
  const bits = text.split('**')
  // An odd number of marks: the last one has no partner, so its text joins the plain text before it.
  if (bits.length % 2 === 0) bits.splice(-2, 2, bits[bits.length - 2] + bits[bits.length - 1])
  // "**Model selection: ** Evaluated…": the space inside the marks moves outside, so it isn't doubled.
  for (let i = 1; i < bits.length; i += 2) {
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(bits[i])!
    bits[i - 1] = bits[i - 1].replace(/\s*$/, (x) => x || m[1])
    bits[i] = m[2]
    if (i + 1 < bits.length) bits[i + 1] = bits[i + 1].replace(/^\s*/, (x) => x || m[3])
  }
  return bits.map((t, i) => (i % 2 ? { text: t, bold: true } : { text: t })).filter((p) => p.text)
}

/** Escaped HTML with **bold** as <b> and web addresses as links. */
const rich = (text: string) => boldParts(text).map((p) => (p.bold ? `<b>${linked(p.text)}</b>` : linked(p.text))).join('')
const LINK_CSS = `  a { color: #0563c1; text-decoration: underline; text-underline-offset: 1.5pt; }\n`

/** "数据驱动商家分层：面向…" / "Data: SQL…" → a short lead-in label, printed bold. */
export function splitLabel(text: string): { label: string; rest: string } | null {
  const m = /^([^:：]{1,18}[:：])\s*(.+)$/s.exec(text)
  // A Latin colon keeps its space ("GPA: 3.53"); a full-width one needs none.
  return m ? { label: m[1].endsWith(':') ? `${m[1]} ` : m[1], rest: m[2] } : null
}

const hasHead = (e: ResumeEntry) => [e.heading, e.subheading, e.dates].some((x) => x.trim())

const isZh = (r: ResumeVersion) => r.language === 'zh'
/** "LIEW YI MIN" → "Liew Yi Min"; mixed-case and Chinese names stay as typed. */
const fileCase = (name: string) => (/[a-z]/.test(name) ? name : name.toLowerCase().replace(/(^|[\s-])[a-z]/g, (c) => c.toUpperCase()))

/**
 * The name a recruiter sees, without the company:
 *   "Emma Liew Yi Min_Business Development Associate_Resume" / "柳仪敏_海外运营_简历"
 * With both languages for one job, ENG_ / CN_ goes first.
 */
export function resumeFileBase(r: ResumeVersion, trackName: string, paired = false, role = ''): string {
  const part = (s: string) => s.replace(/[\\/:*?"<>|_]+/g, ' ').replace(/\s+/g, ' ').trim()
  const job = role || (r.kind === 'tailored' ? r.role || trackName : trackName)
  return [paired ? (isZh(r) ? 'CN' : 'ENG') : '', fileCase(part(r.sections.name)), part(job), isZh(r) ? '简历' : 'Resume'].filter(Boolean).join('_')
}

export const exportFileName = (r: ResumeVersion, trackName: string, ext: string, paired = false, role = '') => `${resumeFileBase(r, trackName, paired, role)}.${ext}`

/** Plain text for copying: bold marks are left out. */
export const resumeText = (r: ResumeVersion) => stripBold(sectionsToText(r.sections, r.language))

/** Self-contained, print-ready A4 HTML. Only the résumé — no app UI. */
export const resumeHtml = (r: ResumeVersion, title = r.name): string => {
  const p = resumeParts(r)
  return `<!doctype html>
<html lang="${p.lang}"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
  @page { ${p.page} }
${p.css}
</style></head>
<body>${p.body}</body></html>`
}

/** One résumé as print rules (@page), its styles and its body, so two can share one document. */
interface HtmlParts {
  lang: string
  page: string
  css: string
  body: string
}

const resumeParts = (r: ResumeVersion): HtmlParts => (r.template === 'modern' ? modernParts(r) : classicParts(r))

/** Prefixes every selector with `scope` (html / body become the scope itself). */
export function scopeCss(css: string, scope: string): string {
  let out = ''
  let i = 0
  while (i < css.length) {
    const open = css.indexOf('{', i)
    if (open < 0) break
    const sel = css.slice(i, open).trim()
    if (sel.startsWith('@')) {
      // A block of rules (@media): scope what's inside.
      let depth = 1
      let j = open + 1
      for (; j < css.length && depth; j++) depth += css[j] === '{' ? 1 : css[j] === '}' ? -1 : 0
      out += `${sel} {\n${scopeCss(css.slice(open + 1, j - 1), scope)}}\n`
      i = j
      continue
    }
    const close = css.indexOf('}', open)
    const one = (x: string) => (x === 'html' || x === 'body' ? scope : x === '*' ? `${scope}, ${scope} *` : x.startsWith('body ') ? `${scope} ${x.slice(5)}` : `${scope} ${x}`)
    out += `  ${sel.split(',').map((x) => one(x.trim())).join(', ')} {${css.slice(open + 1, close)}}\n`
    i = close + 1
  }
  return out
}

/**
 * Several résumés in one print-ready document, each starting on a new page with its own
 * page margins and typography (e.g. English first, then Chinese).
 */
export function combinedHtml(list: ResumeVersion[], title: string): string {
  const parts = list.map(resumeParts)
  return `<!doctype html>
<html lang="${parts[0]?.lang ?? 'en'}"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
  html, body { margin: 0; padding: 0; background: #fff; }
${parts.map((p, i) => `  @page rv${i} { ${p.page} }\n  .rv${i} { page: rv${i}; }\n${i ? `  .rv${i} { break-before: page; page-break-before: always; }\n` : ''}${scopeCss(p.css, `.rv${i}`)}`).join('\n')}
</style></head>
<body>${parts.map((p, i) => `<div class="rv${i}" lang="${p.lang}">${p.body}</div>`).join('\n')}</body></html>`
}

/**
 * Classic: centered name and contact rows, a solid rule under each heading,
 * entry rows as "company | role (centered) | dates (right)", "➤" bullets with
 * bold lead-in labels, optional photo top-right.
 */
function classicParts(r: ResumeVersion): HtmlParts {
  const s = r.sections
  const zh = r.language === 'zh'
  const serif = `"Times New Roman", Times, "Liberation Serif", "Songti SC", STSong, SimSun, "Noto Serif CJK SC", serif`
  const sans = `"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif`
  const bullet = (t: string) => {
    // Bold the user marked wins; otherwise a short lead-in label ("Data: …") is printed bold.
    const l = hasBold(t) ? null : splitLabel(t)
    return `<li>${l ? `<b>${esc(l.label)}</b>${linked(l.rest)}` : rich(t)}</li>`
  }
  const entry = (e: ResumeEntry) => {
    const bullets = units(e.units)
    const sub = clean(e.subheading)
    const head = !hasHead(e)
      ? ''
      : sub
        ? `<div class="row"><span>${esc(clean(e.heading))}</span><span class="mid">${esc(sub)}</span><span class="r">${esc(clean(e.dates))}</span></div>`
        : `<div class="row two"><span>${esc(clean(e.heading))}</span><span class="r">${esc(clean(e.dates))}</span></div>`
    return `<div class="entry">${head}${bullets.length ? `<ul>${bullets.map(bullet).join('')}</ul>` : ''}</div>`
  }
  const block = (key: SectionKey) => {
    const title = esc(sectionTitle(s, r.language, key))
    if (key === 'summary') return clean(s.summary.text) && `<section><h2>${title}</h2><p>${rich(tidy(s.summary.text))}</p></section>`
    if (key === 'skills') return units(s.skills).length && `<section><h2>${title}</h2><ul>${units(s.skills).map(bullet).join('')}</ul></section>`
    const list = s[key].filter((e) => hasHead(e) || units(e.units).length)
    return list.length && `<section><h2>${title}</h2>${list.map(entry).join('')}</section>`
  }
  const photo = s.photo ? `<img class="photo" src="${esc(s.photo)}" alt="">` : ''
  return {
    lang: zh ? 'zh-CN' : 'en',
    page: 'size: A4; margin: 0;',
    css: `
${LINK_CSS}  * { box-sizing: border-box; margin: 0; padding: 0; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { background: #fff; color: #111; font: 10pt/1.34 ${serif}; }
  .page { position: relative; width: 210mm; margin: 0 auto; padding: 9mm 14mm 8mm; background: #fff; }
  .head { text-align: center; margin-bottom: 4px; }
  .has-photo .head { padding: 0 24mm; min-height: 25mm; }
  h1 { font: 700 ${zh ? '20pt' : '21pt'}/1.2 ${zh ? sans : serif}; letter-spacing: ${zh ? '0.04em' : '0.02em'}; }
  .contact { font-size: 9.6pt; margin-top: 2px; }
  .photo { position: absolute; right: 14mm; top: 9mm; width: 20mm; height: 26.7mm; object-fit: cover; }
  section { break-inside: auto; }
  h2 { font: 700 12pt/1.3 ${zh ? sans : serif}; ${zh ? '' : 'letter-spacing: 0.03em; text-transform: uppercase;'} border-bottom: 1.1pt solid #111; padding-bottom: 1pt; margin: 6px 0 2px; break-after: avoid; page-break-after: avoid; }
  .entry { margin-top: 3px; }
  .row { display: grid; grid-template-columns: 1fr auto 1fr; gap: 8pt; font-weight: 700; ${zh ? `font-family: ${sans};` : ''} break-after: avoid; page-break-after: avoid; }
  .row.two { display: flex; justify-content: space-between; }
  .row .mid { text-align: center; }
  .row .r { text-align: right; white-space: nowrap; font-family: ${serif}; }
  ul { list-style: none; }
  li { position: relative; padding-left: 14px; font-size: 9.6pt; ${zh ? 'text-align: justify;' : ''} break-inside: avoid; page-break-inside: avoid; }
  li::before { content: "\\27A4"; position: absolute; left: 0; font-size: 8.5pt; top: 0.6pt; }
  li b { font-weight: 700; ${zh ? `font-family: ${sans};` : ''} }
  p { font-size: 9.6pt; }
  @media screen { body { background: #f5f5f7; } .page { min-height: 297mm; box-shadow: 0 1px 4px rgba(0,0,0,0.08); } }
`,
    body: `<div class="page${photo ? ' has-photo' : ''}">
  ${photo}
  <div class="head">
    ${clean(s.name) ? `<h1>${esc(clean(s.name))}</h1>` : ''}
    ${contactLines(s).map((l) => `<div class="contact">${linked(stripBold(l))}</div>`).join('')}
  </div>
  ${sectionOrder('classic').map(block).filter(Boolean).join('\n')}
</div>`,
  }
}

function modernParts(r: ResumeVersion): HtmlParts {
  const s = r.sections
  const lang = r.language
  const zh = lang === 'zh'
  const title = (k: SectionKey) => esc(sectionTitle(s, lang, k))
  const entry = (e: ResumeSections['experience'][number]) => {
    const bullets = units(e.units)
    const head = [e.heading, e.subheading, e.dates].some((x) => x.trim())
    return `
    <div class="entry">
      ${head ? `<div class="row"><span class="what"><strong>${esc(clean(e.heading))}</strong>${e.subheading.trim() ? `<span class="sub">${esc(clean(e.subheading))}</span>` : ''}</span><span class="dates">${esc(clean(e.dates))}</span></div>` : ''}
      ${bullets.length ? `<ul>${bullets.map((b) => `<li>${rich(b)}</li>`).join('')}</ul>` : ''}
    </div>`
  }
  const sections = sectionOrder('modern')
    .map((k) =>
      k === 'summary'
        ? clean(s.summary.text) && `<section><h2>${title(k)}</h2><p>${rich(tidy(s.summary.text))}</p></section>`
        : k === 'skills'
          ? units(s.skills).length && `<section><h2>${title(k)}</h2>${units(s.skills).map((u) => `<p class="skill">${rich(u)}</p>`).join('')}</section>`
          : s[k].length && `<section><h2>${title(k)}</h2>${s[k].map(entry).join('')}</section>`,
    )
    .filter(Boolean)
  return {
    lang: zh ? 'zh-CN' : 'en',
    page: 'size: A4; margin: 16mm 17mm 17mm;',
    css: `
${LINK_CSS}  * { box-sizing: border-box; }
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
`,
    body: `<div class="page">
  ${clean(s.name) ? `<h1>${esc(clean(s.name))}</h1>` : ''}
  ${contactLines(s).length ? `<div class="contact">${linked(stripBold(contactLines(s).join('  |  ')))}</div>` : ''}
  ${sections.join('\n')}
</div>`,
  }
}

function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function downloadHtml(r: ResumeVersion, trackName: string, paired = false) {
  download(exportFileName(r, trackName, 'html', paired), new Blob([resumeHtml(r, resumeFileBase(r, trackName, paired))], { type: 'text/html;charset=utf-8' }))
}

/** Opens a print-ready page in its own window (no app UI); "Save as PDF" makes the PDF. Call from a click. */
function printHtml(html: string) {
  const w = window.open('', '_blank')
  if (!w) throw new CodedError('export_failed')
  w.document.open()
  // The page title becomes the suggested PDF file name.
  w.document.write(html)
  w.document.close()
  w.focus()
  setTimeout(() => w.print(), 300)
}

export function printResume(r: ResumeVersion, trackName: string, paired = false, role = '') {
  printHtml(resumeHtml(r, resumeFileBase(r, trackName, paired, role)))
}

/** "ENG+CN_Emma Liew Yi Min_Business Development_Resume": the English name, then the job. */
export function combinedFileBase(en: ResumeVersion, role: string, trackName = ''): string {
  return `ENG+CN_${resumeFileBase(en, trackName, false, role)}`
}

/** One PDF with the English résumé first and the Chinese one from a new page. */
export function printCombined(en: ResumeVersion, zh: ResumeVersion, role: string, trackName = '') {
  printHtml(combinedHtml([en, zh], combinedFileBase(en, role, trackName)))
}

// --- DOCX ---------------------------------------------------------------------

/** A4 in twentieths of a point. */
const A4 = { width: 11906, height: 16838 }
const MARGIN = { top: 964, bottom: 964, left: 1020, right: 1020 } // ≈ 1.7 / 1.8 cm
const CLASSIC_MARGIN = { top: 567, bottom: 510, left: 794, right: 794 } // ≈ 1.0 / 0.9 / 1.4 cm

export async function buildDocx(r: ResumeVersion): Promise<Blob> {
  const { AlignmentType, BorderStyle, Document, ExternalHyperlink, LevelFormat, Packer, Paragraph, TabStopType, TextRun } = await import('docx')
  const s = r.sections
  const zh = r.language === 'zh'
  const classic = r.template !== 'modern'
  const margin = classic ? CLASSIC_MARGIN : MARGIN
  const width = A4.width - margin.left - margin.right
  // Classic: Times New Roman + SimSun (headings and labels in Microsoft YaHei for Chinese).
  // Modern: Chinese → Microsoft YaHei with Arial for Latin; English → Calibri throughout.
  const font = classic
    ? { ascii: 'Times New Roman', hAnsi: 'Times New Roman', eastAsia: 'SimSun', cs: 'Times New Roman' }
    : zh
      ? { ascii: 'Arial', hAnsi: 'Arial', eastAsia: 'Microsoft YaHei', cs: 'Arial' }
      : { ascii: 'Calibri', hAnsi: 'Calibri', eastAsia: 'Calibri', cs: 'Calibri' }
  const strong = classic && zh ? { ...font, eastAsia: 'Microsoft YaHei' } : font
  const language = zh ? { value: 'en-US', eastAsia: 'zh-CN' } : { value: 'en-US' }
  const line = classic ? 252 : zh ? 300 : 264 // 1.05 / 1.25 / 1.1 line spacing
  const body = classic ? 19 : 21 // half-points
  const run = (text: string, o: { bold?: boolean; italics?: boolean; size?: number; color?: string; spacing?: number } = {}) =>
    new TextRun({ text, font: o.bold ? strong : font, language, size: o.size ?? body, bold: o.bold, italics: o.italics, color: o.color, characterSpacing: o.spacing })
  /** Text runs with every web address as a blue, underlined hyperlink. */
  const runs = (text: string, o: Parameters<typeof run>[1] = {}) =>
    linkParts(text).map((p) =>
      p.href
        ? new ExternalHyperlink({ link: p.href, children: [new TextRun({ text: p.text, font: o.bold ? strong : font, language, size: o.size ?? body, bold: o.bold, color: '0563C1', underline: {} })] })
        : run(p.text, o),
    )
  /** Runs with **bold** pieces bold (and links kept). */
  const richRuns = (text: string, o: Parameters<typeof run>[1] = {}) => boldParts(text).flatMap((p) => runs(p.text, { ...o, bold: o.bold || p.bold }))
  const labelled = (text: string) => {
    const l = classic && !hasBold(text) ? splitLabel(text) : null
    return l ? [run(l.label, { bold: true }), ...runs(l.rest)] : richRuns(text)
  }

  const heading = (text: string) =>
    new Paragraph({
      keepNext: true,
      spacing: classic ? { before: 140, after: 40, line: 240 } : { before: 200, after: 80, line: 240 },
      border: { bottom: classic ? { style: BorderStyle.SINGLE, size: 10, color: '111111', space: 1 } : { style: BorderStyle.SINGLE, size: 4, color: 'A6A6A6', space: 2 } },
      children: [run(zh ? text : text.toUpperCase(), { bold: true, size: classic ? 24 : 22, spacing: zh ? 20 : 16 })],
    })

  const children: InstanceType<typeof Paragraph>[] = []
  const center = classic ? AlignmentType.CENTER : undefined
  if (clean(s.name)) children.push(new Paragraph({ alignment: center, spacing: { after: 40, line: 240 }, children: [run(clean(s.name), { bold: true, size: classic ? 40 : zh ? 38 : 40, spacing: zh ? 30 : 0 })] }))
  const contact = contactLines(s)
  if (classic) contact.forEach((c, i) => children.push(new Paragraph({ alignment: center, spacing: { after: i === contact.length - 1 ? 80 : 0, line: 240 }, children: runs(stripBold(c)) })))
  else if (contact.length) children.push(new Paragraph({ spacing: { after: 100, line: 240 }, children: runs(stripBold(contact.join('  |  ')), { size: 19, color: '555555' }) }))

  const bulletPara = (b: string, keepNext: boolean) =>
    new Paragraph({ numbering: { reference: 'resume-bullets', level: 0 }, keepLines: true, keepNext, spacing: { after: classic ? 0 : 30, line }, children: labelled(b) })

  for (const k of sectionOrder(r.template)) {
    const title = sectionTitle(s, r.language, k)
    if (k === 'summary') {
      if (clean(s.summary.text)) children.push(heading(title), new Paragraph({ spacing: { after: 40, line }, children: richRuns(tidy(s.summary.text)) }))
      continue
    }
    if (k === 'skills') {
      const skills = units(s.skills)
      if (!skills.length) continue
      children.push(heading(title))
      for (const skill of skills) {
        if (classic) {
          children.push(bulletPara(skill, false))
          continue
        }
        const m = hasBold(skill) ? null : /^([^:：]{1,24})([:：])\s*(.+)$/.exec(skill)
        children.push(new Paragraph({ spacing: { after: 30, line }, children: m ? [run(`${m[1]}${m[2]}${m[2] === ':' ? ' ' : ''}`, { bold: true }), ...runs(m[3])] : richRuns(skill) }))
      }
      continue
    }
    const entries = s[k].filter((e) => hasHead(e) || units(e.units).length)
    if (!entries.length) continue
    children.push(heading(title))
    entries.forEach((e, i) => {
      const bullets = units(e.units)
      if (classic && hasHead(e)) {
        // company ⇥ role (centered) ⇥ dates (right)
        const sub = clean(e.subheading)
        children.push(
          new Paragraph({
            keepNext: true,
            tabStops: [...(sub ? [{ type: TabStopType.CENTER, position: Math.round(width / 2) }] : []), { type: TabStopType.RIGHT, position: width }],
            spacing: { before: i === 0 ? 20 : 60, after: 0, line: 240 },
            children: [run(clean(e.heading), { bold: true }), ...(sub ? [run(`\t${sub}`, { bold: true })] : []), run(`\t${clean(e.dates)}`, { bold: true })],
          }),
        )
      } else if (!classic) {
        if (clean(e.heading) || clean(e.dates)) {
          children.push(
            new Paragraph({
              keepNext: true,
              tabStops: [{ type: TabStopType.RIGHT, position: width }],
              spacing: { before: i === 0 ? 0 : 120, after: clean(e.subheading) ? 0 : 30, line: 240 },
              children: [run(clean(e.heading), { bold: true }), ...(clean(e.dates) ? [run(`\t${clean(e.dates)}`, { size: 19, color: '595959' })] : [])],
            }),
          )
        }
        if (clean(e.subheading)) {
          children.push(new Paragraph({ keepNext: bullets.length > 0, spacing: { after: 30, line: 240 }, children: [run(clean(e.subheading), { italics: !zh, color: '404040' })] }))
        }
      }
      // Keep the first bullet with the entry header.
      bullets.forEach((b, j) => children.push(bulletPara(b, j === 0 && bullets.length > 1)))
    })
  }

  const doc = new Document({
    creator: 'YM Job Board',
    title: r.name,
    styles: { default: { document: { run: { font, size: body }, paragraph: { spacing: { line } } } } },
    numbering: {
      config: [
        {
          reference: 'resume-bullets',
          levels: [
            {
              level: 0,
              format: LevelFormat.BULLET,
              text: classic ? '\u27A4' : '•',
              alignment: AlignmentType.LEFT,
              style: { paragraph: { indent: { left: classic ? 260 : 284, hanging: classic ? 260 : 220 } }, ...(classic ? { run: { size: 15 } } : {}) },
            },
          ],
        },
      ],
    },
    sections: [{ properties: { page: { size: A4, margin } }, children }],
  })
  return Packer.toBlob(doc)
}

export async function downloadDocx(r: ResumeVersion, trackName: string, paired = false, role = '') {
  try {
    download(exportFileName(r, trackName, 'docx', paired, role), await buildDocx(r))
  } catch (e) {
    if (e instanceof CodedError) throw e
    throw new CodedError('export_failed', e instanceof Error ? e.message : undefined)
  }
}

/** A portable copy of this résumé, to keep or to import on another computer. */
export function downloadJson(r: ResumeVersion, trackName: string, paired = false) {
  download(exportFileName(r, trackName, 'json', paired), new Blob([JSON.stringify(resumeToFile(r), null, 2)], { type: 'application/json' }))
}
