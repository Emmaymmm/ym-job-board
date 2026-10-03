// Story Bank (Career Brain): the candidate's real experiences, prepared for
// interviews. Facts are shared and language-neutral; each answer version is
// independent wording in one language and depth, with the same content states
// as résumé text. Nothing here translates or truncates one version into another.
import type { CareerFact } from './careerFacts'
import { CONTENT_STATES, type ContentState } from './resumes'

export type StoryLang = 'en' | 'zh'
export type StoryDepth = '30s' | '60s' | '90s' | '2min' | 'deep'
export const STORY_DEPTHS: readonly StoryDepth[] = ['30s', '60s', '90s', '2min', 'deep']

/** Guided Deep Dive: surface the real experience before any polished answer exists. */
export const DEEP_DIVE_STEPS = [
  'context',
  'problem',
  'why',
  'responsibility',
  'team',
  'decision',
  'options',
  'reasoning',
  'stakeholders',
  'difficulty',
  'steps',
  'change',
  'evidence',
  'learned',
  'differently',
  /** Answers to follow-up questions. */
  'more',
] as const
export type DeepDiveStep = (typeof DEEP_DIVE_STEPS)[number]

export interface StorySuggestion {
  text: string
  reasons: Array<{ dimension: string; note: string }>
  engine: 'ai' | 'demo'
  createdAt: number
}

export interface StoryVersion {
  id: string
  language: StoryLang
  depth: StoryDepth
  text: string
  state: ContentState
  /** Optimize result, shown as Current / Suggested / Why — never applied without Accept. */
  suggestion: StorySuggestion | null
  /** The story's facts when this wording was written; newer or changed facts → "Update Available". */
  basedOnFactIds: string[]
  writtenAt: number
  engine: 'ai' | 'demo' | 'manual'
  updatedAt: number
}

export interface Story {
  id: string
  title: string
  summary: string
  factIds: string[]
  /** What it can show, e.g. "stakeholder management". */
  tags: string[]
  deepDive: Partial<Record<DeepDiveStep, string>>
  versions: StoryVersion[]
  source: 'manual' | 'studio' | 'game_plan'
  createdAt: number
  updatedAt: number
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()) : [])

export function newStory(p: Partial<Story> & { title: string }): Story {
  const now = Date.now()
  return { id: crypto.randomUUID(), summary: '', factIds: [], tags: [], deepDive: {}, versions: [], source: 'manual', createdAt: now, updatedAt: now, ...p }
}

export function parseStories(raw: unknown): Story[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((r) => {
    if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !str(r.title).trim()) return []
    const dd = (r.deepDive && typeof r.deepDive === 'object' ? r.deepDive : {}) as Record<string, unknown>
    return [
      {
        id: r.id,
        title: str(r.title),
        summary: str(r.summary),
        factIds: strs(r.factIds),
        tags: strs(r.tags),
        deepDive: Object.fromEntries(DEEP_DIVE_STEPS.filter((k) => typeof dd[k] === 'string' && dd[k]).map((k) => [k, dd[k] as string])),
        versions: Array.isArray(r.versions)
          ? r.versions.flatMap((v: Record<string, unknown>) =>
              v && typeof v.id === 'string' && (v.language === 'en' || v.language === 'zh') && (STORY_DEPTHS as readonly unknown[]).includes(v.depth)
                ? [
                    {
                      id: v.id,
                      language: v.language,
                      depth: v.depth as StoryDepth,
                      text: str(v.text),
                      state: (CONTENT_STATES as readonly unknown[]).includes(v.state) ? (v.state as ContentState) : 'draft',
                      suggestion:
                        v.suggestion && typeof (v.suggestion as Record<string, unknown>).text === 'string'
                          ? {
                              text: str((v.suggestion as Record<string, unknown>).text),
                              reasons: Array.isArray((v.suggestion as Record<string, unknown>).reasons) ? ((v.suggestion as Record<string, unknown>).reasons as StorySuggestion['reasons']).filter((x) => x && typeof x.note === 'string') : [],
                              engine: (v.suggestion as Record<string, unknown>).engine === 'demo' ? 'demo' : 'ai',
                              createdAt: Number((v.suggestion as Record<string, unknown>).createdAt) || Date.now(),
                            }
                          : null,
                      basedOnFactIds: strs(v.basedOnFactIds),
                      writtenAt: Number(v.writtenAt) || Date.now(),
                      engine: v.engine === 'ai' || v.engine === 'demo' ? v.engine : 'manual',
                      updatedAt: Number(v.updatedAt) || Date.now(),
                    } satisfies StoryVersion,
                  ]
                : [],
            )
          : [],
        source: r.source === 'studio' || r.source === 'game_plan' ? r.source : 'manual',
        createdAt: Number(r.createdAt) || Date.now(),
        updatedAt: Number(r.updatedAt) || Date.now(),
      } satisfies Story,
    ]
  })
}

export const versionOf = (s: Story, language: StoryLang, depth: StoryDepth) => s.versions.find((v) => v.language === language && v.depth === depth)

/** Enough real material for answer versions (the user may still write one by hand). */
export const deepDiveCount = (s: Story) => DEEP_DIVE_STEPS.filter((k) => s.deepDive[k]?.trim()).length
export const isDeveloped = (s: Story) => deepDiveCount(s) >= 5

/** A story counts as prepared once any answer version is confirmed or locked. */
export const isPrepared = (s: Story) => s.versions.some((v) => v.text.trim() && (v.state === 'confirmed' || v.state === 'locked'))

/**
 * New or changed facts since this wording was written. Like résumés, this is
 * only an indicator — the wording is never rewritten automatically.
 */
export function storyUpdateAvailable(story: Story, v: StoryVersion, facts: CareerFact[]): boolean {
  if (!v.text.trim()) return false
  const linked = facts.filter((f) => story.factIds.includes(f.id))
  return linked.some((f) => !v.basedOnFactIds.includes(f.id) || f.updatedAt > v.writtenAt)
}

/** "[id] title — summary (tags)" for AI context. */
export const storyLine = (s: Story) => `[${s.id}] ${s.title}${s.summary ? ` — ${s.summary}` : ''}${s.tags.length ? ` (${s.tags.join(', ')})` : ''}`
