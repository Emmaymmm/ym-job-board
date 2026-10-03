import type { ATSAdapter } from './index'
import { first, indexFrom, meta } from './util'

export const greenhouse: ATSAdapter = {
  id: 'greenhouse',
  detect: (doc, url) => /(^|\.)greenhouse\.io$/.test(url.hostname) || !!doc.querySelector('#application_form, form#application-form[action*="greenhouse"], #grnhse_app, [data-gh-app]'),
  extractJobContext: (doc, url) => ({
    ats: 'greenhouse',
    title: first(doc, ['.app-title', '.job__title h1', 'h1.section-header', 'h1']),
    company: first(doc, ['.company-name', '.job__company', '[data-company]']).replace(/^at\s+/i, '') || meta(doc, 'og:site_name'),
    location: first(doc, ['.location', '.job__location']),
    url: url.href,
    jd: first(doc, ['#content', '.job__description', '.job-post-content']).slice(0, 6000),
  }),
  formRoot: (doc) => doc.querySelector('#application_form, form#application-form, form'),
  hooks: {
    // Greenhouse names repeated rows like education_school_name_0 / job_application[educations][0][degree].
    section: (el) => {
      const s = `${(el as HTMLInputElement).name} ${el.id} ${el.closest('[id*="education" i], [id*="employment" i], [class*="education" i], [class*="employment" i]')?.id ?? ''}`.toLowerCase()
      return /educat/.test(s) ? 'education' : /employ|experience/.test(s) ? 'experience' : ''
    },
    groupIndex: (el) => indexFrom(el.id) ?? indexFrom((el as HTMLInputElement).name),
  },
}
