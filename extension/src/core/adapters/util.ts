import { textOf } from '../dom'

export const meta = (doc: Document, name: string) => doc.querySelector<HTMLMetaElement>(`meta[property="${name}"], meta[name="${name}"]`)?.content?.trim() ?? ''
export const first = (doc: Document, selectors: string[]) => {
  for (const s of selectors) {
    const t = textOf(doc.querySelector(s))
    if (t) return t
  }
  return ''
}
/** "Solutions Engineer at OpenAI" / "OpenAI - Solutions Engineer" → parts, when the page only has a title. */
export function splitTitle(title: string): { role: string; company: string } {
  const at = /^(.+?)\s+(?:at|@)\s+(.+?)(?:\s*[|–-].*)?$/i.exec(title)
  if (at) return { role: at[1].trim(), company: at[2].trim() }
  return { role: '', company: '' }
}
/** Trailing "_2" / "[2]" / "-2" in an id or name → 2. */
export const indexFrom = (s: string): number | null => {
  const m = /(?:_|\[|-)(\d+)\]?(?:_[a-z_]+)?$/i.exec(s) ?? /_(\d+)_/.exec(s)
  return m ? Number(m[1]) : null
}
