import type { ATSAdapter } from './index'
import { first, meta, splitTitle } from './util'

/** Unknown career sites: plain form scanning. Confidence is lowered for anything but basic contact fields. */
export const generic: ATSAdapter = {
  id: 'generic',
  detect: () => true,
  extractJobContext: (doc, url) => {
    const fromTitle = splitTitle(meta(doc, 'og:title') || doc.title)
    return {
      ats: 'generic',
      title: fromTitle.role || first(doc, ['[itemprop="title"]', 'h1']),
      company: fromTitle.company || meta(doc, 'og:site_name') || first(doc, ['[itemprop="hiringOrganization"] [itemprop="name"]']),
      location: first(doc, ['[itemprop="jobLocation"]']),
      url: url.href,
      jd: first(doc, ['[itemprop="description"]', '[class*="job-description" i]', '[id*="job-description" i]']).slice(0, 6000),
    }
  },
  formRoot: (doc) => {
    // The form with the most fillable controls.
    const forms = [...doc.querySelectorAll('form')]
    return forms.sort((a, b) => b.querySelectorAll('input, textarea, select').length - a.querySelectorAll('input, textarea, select').length)[0] ?? doc.body
  },
  hooks: {},
}
