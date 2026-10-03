// Outreach Playbooks (Career Brain): the user's standing rules for messages,
// so they don't have to explain them for every job. Edited only by the user
// (or by accepting a Learning Proposal).
export type PlaybookId = 'boss' | 'linkedin' | 'xiaohongshu'
export type Playbooks = Record<PlaybookId, string[]>

export const DEFAULT_PLAYBOOKS: Playbooks = {
  boss: [
    '简洁，3–4 句以内',
    '不要用「非常感兴趣贵司岗位」之类的套话开头',
    '不要复述整份简历',
    '说明为什么这个具体岗位和我相关',
    '只用 1–2 段最相关的经历',
    '语气自然，不要像模板',
    'AI 产品岗位：突出 AI / 产品项目',
    'FDE / AI 解决方案岗位：突出解决问题、落地实施、面向客户和协调各方的经验',
    '与东南亚相关的岗位：在相关时突出东南亚经验',
  ],
  linkedin: [
    'Short and specific — under 90 words',
    'Lead with why this role, not a generic greeting',
    'Mention one or two directly relevant experiences',
    'End with a clear, low-pressure ask',
  ],
  xiaohongshu: ['像朋友之间的私信，自然、不正式', '先说明在哪里看到的帖子', '一两句话介绍相关背景', '礼貌询问是否方便进一步了解'],
}

export function parsePlaybooks(raw: unknown): Playbooks {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const list = (k: PlaybookId) => (Array.isArray(r[k]) ? (r[k] as unknown[]).filter((x): x is string => typeof x === 'string' && !!x.trim()) : DEFAULT_PLAYBOOKS[k])
  return { boss: list('boss'), linkedin: list('linkedin'), xiaohongshu: list('xiaohongshu') }
}

/** Repeated edits to BOSS greetings, used to propose (never apply) a style rule. */
export interface StyleEdit {
  playbook: PlaybookId
  before: number
  after: number
  at: number
}

export function parseStyleEdits(raw: unknown): StyleEdit[] {
  return Array.isArray(raw)
    ? raw.flatMap((e) => (e && (e.playbook === 'boss' || e.playbook === 'linkedin' || e.playbook === 'xiaohongshu') && Number(e.before) > 0 ? [{ playbook: e.playbook, before: Number(e.before), after: Number(e.after), at: Number(e.at) || Date.now() }] : []))
    : []
}

/** Three recent edits that each cut the message by 20%+ → propose a length rule. */
export function styleProposal(edits: StyleEdit[], playbook: PlaybookId): { rule: string; count: number } | null {
  const recent = edits.filter((e) => e.playbook === playbook).slice(-5)
  const shortened = recent.filter((e) => e.after < e.before * 0.8)
  if (shortened.length < 3) return null
  const target = Math.round(shortened.reduce((n, e) => n + e.after, 0) / shortened.length / 10) * 10
  return { rule: playbook === 'linkedin' ? `Keep it under ${Math.max(target / 6, 30).toFixed(0)} words` : `控制在 ${target} 字以内`, count: shortened.length }
}
