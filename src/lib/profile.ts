import type { Lang } from '../i18n/context'
import type { Profile, ProfileSectionId } from '../types/job'
import { str } from './storage'

export interface ProfileSection {
  id: ProfileSectionId
  label: Record<Lang, string>
  hint: Record<Lang, string>
  /** Alternative headings recognised when importing Markdown. */
  aliases: string[]
}

export const PROFILE_SECTIONS: readonly ProfileSection[] = [
  {
    id: 'basics',
    label: { en: 'Basic Info', zh: '基本信息' },
    hint: {
      en: 'Name, current status (e.g. final-year student, graduating Jun 2027), work authorization, availability, languages. Skip ID numbers — this is sent to Claude.',
      zh: '姓名、当前身份（如：大四学生，2027 年 6 月毕业）、工作签证/身份、可入职时间、语言能力。请勿填写身份证号等敏感信息——这些内容会发送给 Claude。',
    },
    aliases: ['基本信息', 'basics', 'about'],
  },
  {
    id: 'education',
    label: { en: 'Education', zh: '教育经历' },
    hint: {
      en: 'School, degree, major, dates, GPA, relevant courses, honours.',
      zh: '学校、学位、专业、起止时间、GPA、相关课程、荣誉奖项。',
    },
    aliases: ['教育经历', '教育背景'],
  },
  {
    id: 'experience',
    label: { en: 'Experience', zh: '实习/工作经历' },
    hint: {
      en: 'Internships and jobs: company, title, dates, and what you did with measurable results.',
      zh: '实习与工作：公司、职位、时间，以及你做了什么、取得了哪些可量化的成果。',
    },
    aliases: ['实习经历', '工作经历', 'internships', 'work experience'],
  },
  {
    id: 'projects',
    label: { en: 'Projects', zh: '项目经历' },
    hint: {
      en: 'Context, what you built or did, and the outcome. Links welcome.',
      zh: '项目背景、你负责的工作、最终结果。可附链接。',
    },
    aliases: ['项目经历', '项目经验'],
  },
  {
    id: 'skills',
    label: { en: 'Skills', zh: '技能证书' },
    hint: {
      en: 'Technical and domain skills, tools, certifications.',
      zh: '专业技能、工具、证书。',
    },
    aliases: ['技能', '专业技能', 'skills & certifications'],
  },
  {
    id: 'preferences',
    label: { en: 'Job Preferences', zh: '求职意向' },
    hint: {
      en: 'Target roles, cities, industries, company types, salary range, start date. Discover uses this to search.',
      zh: '目标岗位、城市、行业、公司类型、期望薪资、到岗时间。「发现」会据此搜索机会。',
    },
    aliases: ['求职意向', 'preferences', 'job preferences'],
  },
  {
    id: 'answers',
    label: { en: 'Common Answers', zh: '常用网申答案' },
    hint: {
      en: 'Reusable application answers: self-introduction, why this field, strengths, career goals.',
      zh: '可复用的网申回答：自我介绍、求职动机、优势、职业规划等。',
    },
    aliases: ['常用网申答案', '常见问题', 'common answers'],
  },
]

export const emptyProfile = (): Profile => ({
  basics: '',
  education: '',
  experience: '',
  projects: '',
  skills: '',
  preferences: '',
  answers: '',
  updatedAt: 0,
})

export function parseProfile(raw: unknown): Profile {
  const p = emptyProfile()
  if (!raw || typeof raw !== 'object') return p
  const r = raw as Record<string, unknown>
  for (const s of PROFILE_SECTIONS) p[s.id] = str(r[s.id])
  p.updatedAt = typeof r.updatedAt === 'number' ? r.updatedAt : 0
  return p
}

/** Markdown with `##` headings in the given language (default English, as sent to Claude). */
export function profileToMarkdown(profile: Profile, lang: Lang = 'en'): string {
  return (
    `# ${lang === 'zh' ? '关于我' : 'About Me'}\n\n` +
    PROFILE_SECTIONS.filter((s) => profile[s.id].trim())
      .map((s) => `## ${s.label[lang]}\n\n${profile[s.id].trim()}`)
      .join('\n\n') +
    '\n'
  )
}

/** Split Markdown by `##` headings into profile sections. Unknown headings go to Common Answers. */
export function markdownToProfile(md: string): Profile {
  const profile = emptyProfile()
  const find = (heading: string) => {
    const h = heading.trim().toLowerCase()
    return PROFILE_SECTIONS.find((s) => [s.label.en, s.label.zh, ...s.aliases].some((a) => a.toLowerCase() === h))
  }
  let current: ProfileSectionId = 'basics'
  let unknownHeading = ''
  for (const line of md.split(/\r?\n/)) {
    const m = /^#{1,2}\s+(.+)$/.exec(line)
    if (m) {
      const section = find(m[1])
      if (section) {
        current = section.id
        unknownHeading = ''
        continue
      }
      if (line.startsWith('# ')) continue // document title
      current = 'answers'
      unknownHeading = `### ${m[1].trim()}`
      profile.answers += `${profile.answers ? '\n\n' : ''}${unknownHeading}`
      continue
    }
    profile[current] += (profile[current] ? '\n' : '') + line
  }
  for (const s of PROFILE_SECTIONS) profile[s.id] = profile[s.id].trim()
  profile.updatedAt = Date.now()
  return profile
}

export const isProfileEmpty = (p: Profile) => PROFILE_SECTIONS.every((s) => !p[s.id].trim())
