// One plain Markdown file with the main base résumés and the Experience Bank (Career Brain facts),
// for giving to any AI tool (ChatGPT, Gemini, Claude…). Downloaded to the user's computer only.
import { factLine, type CareerFact } from './careerFacts'
import { currentSections } from './forge'
import { primaryBase, sectionsToText, type ResumeLibrary } from './resumes'

export function careerMarkdown(lib: ResumeLibrary, facts: CareerFact[], now = new Date()): string {
  const en = primaryBase(lib, 'en')
  const zh = primaryBase(lib, 'zh')
  const byCat = new Map<string, CareerFact[]>()
  for (const f of facts) byCat.set(f.category, [...(byCat.get(f.category) ?? []), f])
  return [
    `# Career data — main résumés and Experience Bank`,
    ``,
    `Exported from YM Job Board on ${now.toISOString().slice(0, 10)}. Private: share only with tools you trust.`,
    ``,
    `## How to use this`,
    ``,
    `- Tailor a résumé to a job by starting from the main résumé in the same language. Never translate one language into the other; each is written on its own.`,
    `- Use only facts from the main résumés and the Experience Bank below. Do not invent numbers, titles, tools or results, and don't upgrade "supported" to "led".`,
    `- English résumés follow Singapore (NUS / NTU / SMU) conventions: action verb first, British spelling, no full stop at the end of bullets.`,
    `- Write plainly, like a person describing their own work. No buzzwords or hype, nothing that reads as AI-written.`,
    `- Keep the personal website and LinkedIn links in the header.`,
    ``,
    `## Main résumé — English${en ? ` (“${en.name}”)` : ''}`,
    ``,
    en ? sectionsToText(currentSections(en), 'en') : '(none set)',
    ``,
    `## 主简历 — 中文${zh ? `（「${zh.name}」）` : ''}`,
    ``,
    zh ? sectionsToText(currentSections(zh), 'zh') : '（未设置）',
    ``,
    `## Experience Bank (${facts.length} facts)`,
    ``,
    ...[...byCat].flatMap(([cat, list]) => [`### ${cat}`, ``, ...list.map((f) => `- ${factLine(f).replace(/^\[[^\]]+\]\s*/, '')}`), ``]),
  ].join('\n')
}

export function downloadCareerMarkdown(lib: ResumeLibrary, facts: CareerFact[]) {
  const blob = new Blob([careerMarkdown(lib, facts)], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  Object.assign(document.createElement('a'), { href: url, download: `career-data_${new Date().toISOString().slice(0, 10)}.md` }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
