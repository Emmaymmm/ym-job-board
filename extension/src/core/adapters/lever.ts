import { textOf } from '../dom'
import type { ATSAdapter } from './index'
import { first, meta } from './util'

export const lever: ATSAdapter = {
  id: 'lever',
  detect: (doc, url) => /(^|\.)lever\.co$/.test(url.hostname) || !!doc.querySelector('.application-form .application-question, form[action*="lever.co"]'),
  extractJobContext: (doc, url) => ({
    ats: 'lever',
    title: first(doc, ['.posting-headline h2', '.posting-header h2', 'h2']),
    // Lever puts the company in the logo alt text or the page title ("Company - Role").
    company: doc.querySelector<HTMLImageElement>('.main-header-logo img')?.alt?.trim() || meta(doc, 'og:site_name') || doc.title.split(/\s+[-–]\s+/)[0]?.trim() || '',
    location: first(doc, ['.posting-categories .location', '.posting-categories .sort-by-location']),
    url: url.href,
    jd: first(doc, ['[data-qa="job-description"]', '.section-wrapper .section.page-centered', '.content']).slice(0, 6000),
  }),
  formRoot: (doc) => doc.querySelector('.application-form, #application-form, form'),
  hooks: {
    label: (el) => {
      const q = el.closest('.application-question, li')
      return textOf(q?.querySelector('.application-label, .text')) || null
    },
  },
}
