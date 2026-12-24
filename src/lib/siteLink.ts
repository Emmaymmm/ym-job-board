// The personal website that goes on every résumé (both languages, base and tailored), as a short
// labelled link next to the contact details so a reader sees it straight away and can open it.
// Added only where it's missing; nothing already on a résumé is removed or reordered.
import type { ResumeVersion } from './resumes'

export const PERSONAL_SITE = 'emmaymmm.github.io'

/** "Portfolio: emmaymmm.github.io" / "作品集：emmaymmm.github.io" — the export turns the address into a link. */
export const siteLabel = (lang: 'en' | 'zh') => (lang === 'zh' ? `作品集：${PERSONAL_SITE}` : `Portfolio: ${PERSONAL_SITE}`)

const has = (text: string) => text.toLowerCase().includes(PERSONAL_SITE)

/** Contact rows with the site added: before the LinkedIn part when there is one, else at the end of the last row. */
export function contactWithSite(contact: string, lang: 'en' | 'zh'): string {
  if (has(contact)) return contact
  const label = siteLabel(lang)
  if (!contact.trim()) return label
  const rows = contact.split('\n')
  const li = rows.findIndex((r) => /linkedin\.com/i.test(r))
  if (li >= 0) {
    const parts = rows[li].split(/(\s*[|·]\s*)/)
    const at = parts.findIndex((p) => /linkedin\.com/i.test(p))
    parts.splice(at, 0, label, ' | ')
    rows[li] = parts.join('')
  } else {
    let last = rows.length - 1
    while (last > 0 && !rows[last].trim()) last--
    rows[last] = rows[last].trim() ? `${rows[last]} | ${label}` : label
  }
  return rows.join('\n')
}

/** The A4 editor's copy: its single website field gets the site first, keeping what was there. */
function forgeWithSite(forge: Record<string, unknown>, lang: 'en' | 'zh'): Record<string, unknown> {
  if (has(JSON.stringify(forge))) return forge
  const profile = forge.profile && typeof forge.profile === 'object' ? (forge.profile as Record<string, unknown>) : {}
  const website = typeof profile.website === 'string' ? profile.website.trim() : ''
  return { ...forge, profile: { ...profile, website: website ? `${siteLabel(lang)} | ${website}` : siteLabel(lang) } }
}

/** The résumé with the personal website on it (unchanged when it's already there). */
export function withSiteLink(r: ResumeVersion): ResumeVersion {
  const contact = contactWithSite(r.sections.contact, r.language)
  const forge = r.forge ? forgeWithSite(r.forge, r.language) : undefined
  if (contact === r.sections.contact && forge === r.forge) return r
  return { ...r, sections: { ...r.sections, contact }, ...(forge ? { forge } : {}) }
}
