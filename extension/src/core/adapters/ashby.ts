import type { ATSAdapter } from './index'
import { first, meta } from './util'

export const ashby: ATSAdapter = {
  id: 'ashby',
  detect: (doc, url) => /(^|\.)ashbyhq\.com$/.test(url.hostname) || !!doc.querySelector('[class*="ashby-application-form"], input[name^="_systemfield_"]'),
  extractJobContext: (doc, url) => ({
    ats: 'ashby',
    title: first(doc, ['h1[class*="title" i]', '.ashby-job-posting-heading', 'h1']),
    company: meta(doc, 'og:site_name') || first(doc, ['[class*="companyName" i]']) || doc.title.split(/\s+[@|–-]\s+/).at(-1)?.trim() || '',
    location: first(doc, ['[class*="location" i]']),
    url: url.href,
    jd: first(doc, ['[class*="descriptionText" i]', '[class*="job-posting-description" i]', 'article']).slice(0, 6000),
  }),
  formRoot: (doc) => doc.querySelector('[class*="ashby-application-form"], form'),
  hooks: {},
}
