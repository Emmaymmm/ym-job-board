import { textOf } from '../dom'
import type { ATSAdapter } from './index'
import { first } from './util'

/** Workday: multi-step, dynamic, data-automation-id markup. Rescanned on every step. */
export const workday: ATSAdapter = {
  id: 'workday',
  detect: (doc, url) => /myworkday(jobs|site)\.com$/.test(url.hostname) || !!doc.querySelector('[data-automation-id="applyFlowPage"], [data-automation-id="progressBar"]'),
  extractJobContext: (doc, url) => ({
    ats: 'workday',
    title: first(doc, ['[data-automation-id="jobPostingHeader"]', '[data-automation-id="jobTitle"]', 'h2']),
    company: first(doc, ['[data-automation-id="companyName"]']) || url.hostname.split('.')[0].replace(/^wd\d+$/, ''),
    location: first(doc, ['[data-automation-id="locations"]']),
    url: url.href,
    jd: first(doc, ['[data-automation-id="jobPostingDescription"]']).slice(0, 6000),
  }),
  formRoot: (doc) => doc.querySelector('[data-automation-id="applyFlowPage"]') ?? doc.body,
  stepLabel: (doc) => textOf(doc.querySelector('[data-automation-id="progressBar"] [aria-current="step"], [data-automation-id="progressBarActiveStep"]')) || first(doc, ['[data-automation-id="applyFlowPage"] h2']),
  hooks: {
    section: (el) => {
      const s = el.closest('[data-automation-id^="education"], [data-automation-id^="workExperience"]')?.getAttribute('data-automation-id') ?? ''
      return /^education/i.test(s) ? 'education' : /^workExperience/i.test(s) ? 'experience' : ''
    },
    groupIndex: (el) => {
      const s = el.closest('[data-automation-id^="education-"], [data-automation-id^="workExperience-"]')?.getAttribute('data-automation-id') ?? ''
      const m = /-(\d+)$/.exec(s)
      return m ? Number(m[1]) - 1 : null
    },
    label: (el) => {
      const field = el.closest('[data-automation-id^="formField-"]')
      return textOf(field?.querySelector('label')) || null
    },
  },
}
