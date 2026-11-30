// Field classification and suggestions. Values come only from the synced,
// user-confirmed Autofill Profile and Answer Library — never from guesses.
// Visa, salary, legal and demographic questions are never pre-decided.
import type { AutofillAnswer, AutofillProfile, Lang, Market } from '../../../src/shared/autofill'
import { formatDate, formatPhone, matchOption } from './format'
import type { AdapterId, AssistContext, Confidence, FieldKey, FieldView, RawField, Suggestion } from './types'

interface Rule {
  key: FieldKey
  re: RegExp
  /** Only for these kinds (e.g. résumé = file). */
  kinds?: RawField['kind'][]
}

// Order matters: sensitive categories first, so "legally authorized" never reads as a name field.
const RULES: Rule[] = [
  { key: 'demographic', re: /gender|\bsex\b|race|ethnic|hispanic|latin[oa]|disab|veteran|pronoun|sexual orientation|transgender|self[- ]identif|性别|民族|残疾|退伍/ },
  { key: 'work_auth', re: /legally (authori[sz]ed|eligible|able)|authori[sz]ed to work|eligib\w* to work|right to work|work (permit|authori[sz]ation)|工作许可|合法.{0,6}工作/ },
  { key: 'visa', re: /sponsor|visa|签证|担保/ },
  { key: 'legal', re: /certif(y|ication that)|attest|acknowledg|i agree|agree to|consent|terms (and|&) conditions|privacy (policy|notice)|accurate|truthful|true and (correct|complete)|background check|declar|i understand|声明|同意|承诺|属实/ },
  { key: 'salary', re: /salary|compensation|pay (expectation|range)|expected (pay|ctc|rate)|desired pay|期望薪资|薪资|薪酬|待遇/ },
  { key: 'notice', re: /notice period|通知期|离职.{0,4}通知/ },
  { key: 'edu_end', re: /graduation (date|year|month)|expected graduation|when (did|will) you graduate|毕业(时间|日期|年份)/ },
  { key: 'start_date', re: /earliest start|start(ing)? date|available to start|when can you start|availability date|到岗|入职时间|可入职/ },
  { key: 'relocation', re: /relocat|异地|搬迁/ },
  { key: 'resume', re: /resume|résumé|\bcv\b|简历/, kinds: ['file'] },
  { key: 'cover_letter', re: /cover letter|求职信/, kinds: ['file'] },
  { key: 'gpa', re: /\bgpa\b|grade point|绩点|成绩/ },
  { key: 'years_exp', re: /years? of [\w\s/-]{0,30}experience|how many years|工作年限|几年.{0,6}经验/ },
  // Open-ended questions (before name/company rules: "Why this company?" is not a company field).
  { key: 'open', re: /\bwhy\b|describe|tell us|tell me|explain|what (excites|interests|motivates|attracts)|share an? example|anything else|cover letter|additional information|为什么|请描述|介绍一下|谈谈|说说|补充/ },
  { key: 'preferred_name', re: /preferred (first )?name|nickname|goes by|英文名|昵称/ },
  { key: 'first_name', re: /first name|given name|forename|firstname|^名$|名字/ },
  { key: 'last_name', re: /last name|family name|surname|lastname|^姓$|姓氏/ },
  { key: 'full_name', re: /full name|^name$|your name|legal name|^姓名/ },
  { key: 'email', re: /e-?mail|邮箱|电子邮件/ },
  // "Phone device type" (Mobile / Home) is not a number.
  { key: 'unknown', re: /device type|phone type|电话类型/ },
  { key: 'phone_code', re: /country (phone )?code|phone code|dial(ing)? code|phone (country|prefix)|countryphonecode|区号|国家代码/ },
  { key: 'phone', re: /phone|mobile|\btel\b|cell|手机|电话/ },
  { key: 'linkedin', re: /linkedin|领英/ },
  { key: 'github', re: /github/ },
  { key: 'portfolio', re: /portfolio|作品集|dribbble|behance/ },
  { key: 'website', re: /website|personal (site|url|page)|blog|个人网站|主页|\burl\b|other link/ },
  { key: 'address', re: /street|address line|address|postal|zip|邮编|地址/ },
  { key: 'city', re: /\bcity\b|城市/ },
  { key: 'country', re: /\bcountry\b|国家|nation(?!ality)/ },
  { key: 'location', re: /location|where are you (based|located)|current(ly)? (live|reside)|所在地|现居/ },
  { key: 'school', re: /school|university|college|institution|学校|院校|大学/ },
  { key: 'degree', re: /degree|qualification|学位|学历/ },
  { key: 'major', re: /major|field of study|discipline|concentration|专业/ },
  { key: 'skills', re: /skills?|技能/ },
  { key: 'current_company', re: /current (company|employer)|present employer|目前.{0,2}(公司|单位)/ },
  { key: 'current_title', re: /current (title|role|position)|目前.{0,2}(职位|岗位)/ },
  { key: 'company', re: /company|employer|organi[sz]ation|公司|单位/ },
  { key: 'title', re: /job title|\btitle\b|position|\brole\b|职位|岗位|头衔/ },
  // Last resort: a bare "Name" (after "School name", "Company name"… had their chance).
  { key: 'full_name', re: /\bname\b/ },
]

const START = /start|from|begin|开始|入学|入职/
const END = /end|to\b|until|graduat|finish|结束|毕业|离职/

function keyOf(f: RawField): FieldKey {
  const label = f.label.toLowerCase()
  const all = `${label} ${f.hint.toLowerCase()}`
  if (f.kind === 'file') {
    if (/cover/.test(all)) return 'cover_letter'
    return 'resume'
  }
  // Dates inside repeated sections.
  if (f.section && (f.kind === 'date' || f.kind === 'month' || f.dateFormat || /date|year|month|日期|时间|年份|月份/.test(all))) {
    const end = END.test(all) && !START.test(label)
    if (f.section === 'education') return end ? 'edu_end' : 'edu_start'
    if (f.section === 'experience') return end ? 'exp_end' : 'exp_start'
  }
  if (f.section === 'experience' && (f.kind === 'textarea' || /description|responsibilit|summary|描述|职责/.test(all))) return 'exp_description'
  for (const r of RULES) {
    if (r.kinds && !r.kinds.includes(f.kind)) continue
    // Label first: names and ids are noisy ("name" is in every input's name).
    if (r.re.test(label)) return r.key
  }
  for (const r of RULES) {
    if (r.kinds && !r.kinds.includes(f.kind)) continue
    if (r.key === 'open' || r.key === 'legal' || r.key === 'full_name') continue
    if (r.re.test(f.hint.toLowerCase())) return r.key
  }
  if (f.kind === 'textarea' && f.label.length > 25) return 'open'
  if (f.kind === 'checkbox' && f.options.length <= 1 && f.label.length > 40) return 'legal'
  return 'unknown'
}

const hasCjk = (s: string) => /[一-鿿]/.test(s)

function answerFor(p: AutofillProfile, key: string, market: Market): { text: string; detail: 'market' | 'any' } | null {
  const a: AutofillAnswer | undefined = p.applicationAnswers.find((x) => x.key === key)
  const v = a?.values[market]?.trim()
  if (v) return { text: v, detail: 'market' }
  const any = a?.values.any?.trim()
  return any ? { text: any, detail: 'any' } : null
}

export interface Classified {
  key: FieldKey
  confidence: Confidence
  suggestion: Suggestion | null
  note: string
}

const ZH_NOTES: Record<string, string> = {
  'Day not in your profile — set to the 1st; check it.': '资料中没有具体日期——已设为 1 号，请检查。',
  'The field does not say which date format it wants — check before inserting.': '字段没有说明日期格式——插入前请检查。',
  'The field is short — only the local number is suggested.': '字段较短——只建议填写本地号码。',
}
const localize = (note: string, L: Lang) => (L === 'zh' && note ? (ZH_NOTES[note] ?? note) : note)

const MARKET_NAME: Record<Market, Record<Lang, string>> = { cn: { en: 'China', zh: '中国' }, my: { en: 'International', zh: '海外' } }

/**
 * Classify one field and suggest a value. `formHasPhoneCode` lets a phone field
 * hold only the local number when the form asks for the country code separately.
 */
export function classify(f: RawField, p: AutofillProfile | null, ctx: AssistContext, adapter: AdapterId, formHasPhoneCode: boolean): Classified {
  const key = keyOf(f)
  const L = ctx.language
  const t = (en: string, zh: string) => (L === 'zh' ? zh : en)
  const profileSrc = (v: string, display = v, detail = t('Application Profile', '求职资料')): Suggestion => ({ value: v, display, source: 'profile', sourceDetail: detail })
  const none = (confidence: Confidence, note = ''): Classified => ({ key, confidence, suggestion: null, note })

  if (key === 'demographic') return none('optional', t('Voluntary — answer it yourself, or leave it.', '自愿填写——请自行决定是否回答。'))
  if (key === 'legal') return none('manual', t('Manual Confirmation Required — read it and decide yourself.', '需手动确认——请阅读后自行决定。'))
  if (key === 'resume' || key === 'cover_letter') return none('file')
  if (key === 'open') return none('open', '')
  if (key === 'gpa') return none('needs_input', t('Not in your profile — never filled in for you.', '资料中没有——不会替你填写。'))
  if (!p) return none('needs_input', t('Sync your Career Profile from the Career Workspace first.', '请先从求职工作台同步资料。'))

  const pe = p.personal
  const edu = p.education[f.groupIndex] ?? (f.section === 'education' ? undefined : p.education[0])
  const exp = p.experiences[f.groupIndex] ?? (f.section === 'experience' ? undefined : p.experiences[0])

  // Answer Library: market-specific first, then "any market". Never collapsed into one universal answer.
  const fromAnswer = (answerKey: string, confidence: Confidence, label: string): Classified => {
    const a = answerFor(p, answerKey, ctx.market)
    if (!a) return none('needs_input', t('No saved answer — answer it yourself.', '没有已保存的回答——请自行填写。'))
    const detail = `${label} · ${a.detail === 'market' ? MARKET_NAME[ctx.market][L] : t('All markets', '所有市场')} · ${t('Answer Library', '回答库')}`
    let value = a.text
    let display = a.text
    let note = ''
    if (f.options.length) {
      const opt = matchOption(f.options, a.text)
      if (!opt) return { key, confidence: 'needs_input', suggestion: null, note: t(`Saved answer: “${a.text}” — choose the matching option yourself.`, `已保存的回答：「${a.text}」——请自行选择对应选项。`) }
      value = opt.value
      display = opt.label
    }
    // Wording is per language; a saved answer in the other language is shown, not translated.
    if (hasCjk(a.text) !== (L === 'zh')) {
      note = t('Saved answer is in another language — not translated. Review it.', '已保存的回答是另一种语言——不会自动翻译，请检查。')
      if (confidence === 'confirmed') confidence = 'review'
    }
    return { key, confidence, suggestion: { value, display, source: 'answer_library', sourceDetail: detail, ref: `answer:${answerKey}:${a.detail === 'market' ? ctx.market : 'any'}` }, note }
  }

  const simple = (v: string | undefined, confidence: Confidence = 'confirmed', note = ''): Classified => {
    if (!v?.trim()) return none('needs_input', t('Not in your Application Profile.', '求职资料中没有。'))
    if (f.options.length) {
      const opt = matchOption(f.options, v)
      return opt ? { key, confidence, suggestion: profileSrc(opt.value, opt.label), note } : none('review', t(`Your profile says “${v}” — no exact option; choose yourself.`, `资料中为「${v}」——没有完全对应的选项，请自行选择。`))
    }
    return { key, confidence, suggestion: profileSrc(v.trim()), note }
  }

  const date = (v: string | undefined): Classified => {
    if (!v) return none('needs_input', t('No date in your profile.', '资料中没有该日期。'))
    const d = formatDate(v, f)
    if (!d) return none('review', t(`Your profile has ${v}; the field's format is unclear — enter it yourself.`, `资料中为 ${v}；无法判断字段格式，请自行填写。`))
    return { key, confidence: d.exact ? 'confirmed' : 'review', suggestion: profileSrc(d.value, d.value), note: localize(d.note, L) }
  }

  let r: Classified
  switch (key) {
    case 'first_name':
      r = simple(pe.firstName)
      break
    case 'last_name':
      r = simple(pe.lastName)
      break
    case 'full_name':
      r = simple(hasCjk(pe.lastName + pe.firstName) ? `${pe.lastName}${pe.firstName}` : [pe.firstName, pe.lastName].filter(Boolean).join(' '))
      break
    case 'preferred_name':
      r = pe.preferredName ? simple(pe.preferredName) : simple(pe.firstName, 'review', t('No preferred name saved — first name suggested.', '未保存常用名——建议使用名字。'))
      break
    case 'email':
      r = simple(pe.email)
      break
    case 'phone_code':
      r = simple(pe.phoneCountryCode)
      break
    case 'phone': {
      const ph = formatPhone(pe.phoneCountryCode, pe.phoneNumber, f, formHasPhoneCode)
      r = ph ? { key, confidence: ph.exact ? 'confirmed' : 'review', suggestion: profileSrc(ph.value), note: localize(ph.note, L) } : none('needs_input', t('No phone number in your profile.', '资料中没有电话。'))
      break
    }
    case 'linkedin':
      r = simple(pe.linkedin)
      break
    case 'github':
      r = simple(pe.github)
      break
    case 'portfolio':
      r = simple(pe.portfolio)
      break
    case 'website':
      // Never a GitHub or LinkedIn link in a website field.
      r = simple(pe.website)
      break
    case 'city':
      r = simple(pe.city, 'review')
      break
    case 'country':
      r = simple(pe.country)
      break
    case 'location':
      r = simple([pe.city, pe.country].filter(Boolean).join(', '), 'review')
      break
    case 'address':
      r = simple(pe.address, 'review')
      break
    case 'school':
      r = simple(edu?.school)
      break
    case 'degree':
      r = simple(edu?.degree)
      break
    case 'major':
      r = simple(edu?.major)
      break
    case 'edu_start':
      r = date(edu?.start)
      break
    case 'edu_end':
      r = date(edu?.end)
      break
    case 'company':
      r = simple(exp?.company)
      break
    case 'title':
      r = simple(exp?.title)
      break
    case 'exp_start':
      r = date(exp?.start)
      break
    case 'exp_end':
      r = exp?.current ? none('review', t('Current role — tick "I currently work here" if the form has it.', '当前在职——如有「目前在职」选项请勾选。')) : date(exp?.end)
      break
    case 'exp_description': {
      const s = exp?.summary?.trim() ?? ''
      // Never dump a whole résumé into a small field.
      r = !s ? none('needs_input', t('No summary saved for this role.', '该经历没有保存简介。')) : f.maxLength && s.length > f.maxLength ? none('review', t(`Your summary is longer than ${f.maxLength} characters — shorten it yourself.`, `简介超过 ${f.maxLength} 字——请自行精简。`)) : { key, confidence: 'review', suggestion: profileSrc(s), note: '' }
      break
    }
    case 'current_company':
    case 'current_title': {
      const cur = p.experiences.find((e) => e.current) ?? p.experiences[0]
      r = simple(key === 'current_company' ? cur?.company : cur?.title, 'review')
      break
    }
    case 'skills': {
      if (f.options.length > 1) {
        // Chips / checkboxes: only skills the profile lists.
        const hits = f.options.filter((o) => p.skills.some((s) => s.toLowerCase() === o.label.toLowerCase()))
        r = hits.length ? { key, confidence: 'review', suggestion: { value: hits.map((h) => h.value).join('\n'), display: hits.map((h) => h.label).join(', '), source: 'skills', sourceDetail: t('Confirmed skills', '已确认的技能') }, note: '' } : none('needs_input', t('None of the listed options is in your confirmed skills.', '列出的选项都不在已确认的技能中。'))
      } else r = p.skills.length ? { key, confidence: 'review', suggestion: { value: p.skills.join(', '), display: p.skills.join(', '), source: 'skills', sourceDetail: t('Confirmed skills', '已确认的技能') }, note: '' } : none('needs_input')
      break
    }
    case 'years_exp': {
      // "Years of AI experience" is not total experience — only a confirmed answer or your judgment.
      const specific = /years? of (?!professional|relevant|work|total|full[- ]time)\w[\w\s/-]{0,25}experience/i.test(f.label) || /experience\b[^?]{0,30}\b(with|in|using)\s+(?!total\b|all\b|general\b)\S/i.test(f.label)
      r = specific ? none('needs_input', t('Asks about a specific kind of experience — count only the relevant roles yourself.', '问的是特定领域的经验——请只计算相关经历。')) : fromAnswer('years_exp', 'review', t('Years of experience', '工作年限'))
      break
    }
    case 'work_auth':
      r = fromAnswer('work_auth', 'manual', t('Work authorization', '工作许可'))
      if (r.confidence !== 'needs_input') r = { ...r, confidence: 'manual', note: [t('Manual Confirmation Required.', '需手动确认。'), r.note].filter(Boolean).join(' ') }
      break
    case 'visa':
      r = fromAnswer('visa', 'review', t('Visa sponsorship', '签证需求'))
      break
    case 'salary':
      r = fromAnswer('salary', 'review', t('Expected salary', '期望薪资'))
      break
    case 'notice':
      r = fromAnswer('notice', 'review', t('Notice period', '离职通知期'))
      break
    case 'start_date':
      r = fromAnswer('start_date', 'review', t('Earliest start date', '最早到岗时间'))
      break
    case 'relocation':
      r = fromAnswer('relocation', 'review', t('Relocation', '异地意愿'))
      break
    default:
      r = none('needs_input', adapter === 'generic' ? t('Unrecognised field (Generic Form Mode).', '无法识别的字段（通用表单模式）。') : '')
  }

  const path = profilePath(key, f.groupIndex)
  if (r.suggestion && r.suggestion.source === 'profile' && path) r = { ...r, suggestion: { ...r.suggestion, ref: path } }
  // Custom dropdowns are chosen by the user, never scripted.
  if (f.kind === 'combobox' && r.suggestion) r = { ...r, confidence: r.confidence === 'confirmed' ? 'review' : r.confidence, note: [t(`Choose “${r.suggestion.display}” in the dropdown yourself.`, `请在下拉框中自行选择「${r.suggestion.display}」。`), r.note].filter(Boolean).join(' ') }
  // Generic Form Mode: only clear contact fields stay "Confirmed".
  if (adapter === 'generic' && r.confidence === 'confirmed' && !['first_name', 'last_name', 'full_name', 'email', 'phone', 'linkedin', 'github'].includes(key)) r = { ...r, confidence: 'review', note: [r.note, t('Generic Form Mode — please review.', '通用表单模式——请检查。')].filter(Boolean).join(' ') }
  return r
}

/** Application Profile path a field's value came from (for "Possible update" proposals). */
function profilePath(key: FieldKey, i: number): string {
  const personal: Partial<Record<FieldKey, string>> = { phone: 'phoneNumber', first_name: 'firstName', last_name: 'lastName', preferred_name: 'preferredName', email: 'email', phone_code: 'phoneCountryCode', city: 'city', country: 'country', address: 'address', linkedin: 'linkedin', website: 'website', portfolio: 'portfolio', github: 'github' }
  const edu: Partial<Record<FieldKey, string>> = { school: 'school', degree: 'degree', major: 'major', edu_start: 'start', edu_end: 'end' }
  const exp: Partial<Record<FieldKey, string>> = { company: 'company', title: 'title', exp_start: 'start', exp_end: 'end' }
  if (personal[key]) return `personal.${personal[key]}`
  if (edu[key]) return `education.${i}.${edu[key]}`
  if (exp[key]) return `experiences.${i}.${exp[key]}`
  return ''
}

export function toView(f: RawField, c: Classified): Omit<FieldView, 'state'> {
  return {
    id: f.id,
    kind: f.kind,
    label: f.label,
    key: c.key,
    confidence: c.confidence,
    required: f.required,
    maxLength: f.maxLength,
    options: f.options.slice(0, 50),
    value: f.value.slice(0, 160),
    suggestion: c.suggestion,
    note: c.note,
    groupIndex: f.groupIndex,
    section: f.section,
    attached: f.kind === 'file' && !!f.value,
  }
}
