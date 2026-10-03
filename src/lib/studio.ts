// Application Studio state, stored on the tracker Job (the Application).
// AI prepares; the user reviews, sends and submits everything themselves.
import { JdAnalysisSchema, type JdAnalysisResult, type SourceKind } from './schemas'
import type { ResumeLang } from './resumes'

export type MaterialType =
  | 'boss_greeting'
  | 'boss_followup'
  | 'selling_points'
  | 'linkedin_recruiter'
  | 'linkedin_connection'
  | 'application_intro'
  | 'cover_letter'
  | 'screening_answer'
  | 'xiaohongshu_dm'
  | 'short_intro'
  | 'background_summary'
  | 'other'

export const MATERIAL_TYPES: readonly MaterialType[] = [
  'boss_greeting',
  'boss_followup',
  'selling_points',
  'linkedin_recruiter',
  'linkedin_connection',
  'application_intro',
  'cover_letter',
  'screening_answer',
  'xiaohongshu_dm',
  'short_intro',
  'background_summary',
  'other',
]

/** Which materials make sense for where the job was posted. */
export const MATERIALS_BY_SOURCE: Record<SourceKind, MaterialType[]> = {
  boss: ['boss_greeting', 'selling_points', 'boss_followup'],
  linkedin: ['linkedin_recruiter', 'linkedin_connection', 'application_intro'],
  official: ['cover_letter', 'screening_answer'],
  xiaohongshu: ['xiaohongshu_dm', 'short_intro', 'background_summary'],
  jobstreet: ['application_intro', 'cover_letter', 'screening_answer'],
  hiredly: ['application_intro', 'cover_letter', 'screening_answer'],
  other: ['application_intro', 'cover_letter', 'screening_answer'],
}

export interface ApplicationMaterial {
  id: string
  type: MaterialType
  language: ResumeLang
  content: string
  /** Generated content starts as draft; the user confirms it. */
  status: 'draft' | 'confirmed'
  rationale: string
  /** For screening answers: the question asked. */
  question: string
  engine: 'ai' | 'demo' | 'manual'
  editCount: number
  createdAt: number
  updatedAt: number
}

export type JdAnalysis = JdAnalysisResult & { engine: 'ai' | 'demo'; analyzedAt: number }

export type ChecklistKey = 'jd_reviewed' | 'resume_selected' | 'resume_tailored' | 'message_prepared' | 'answers_reviewed'
export const CHECKLIST: readonly ChecklistKey[] = ['jd_reviewed', 'resume_selected', 'resume_tailored', 'message_prepared', 'answers_reviewed']

export interface StudioState {
  language: ResumeLang | ''
  /** True once the user picked the language themselves. */
  languageSet: boolean
  trackId: string
  trackSet: boolean
  baseResumeId: string
  tailoredResumeId: string
  jdAnalysis: JdAnalysis | null
  materials: ApplicationMaterial[]
  checklist: Partial<Record<ChecklistKey, boolean>>
  /** When the user last opened the original posting — informational only, never marks Applied. */
  sourceOpenedAt: number
  appliedAt: number
}

export const emptyStudio = (): StudioState => ({
  language: '',
  languageSet: false,
  trackId: '',
  trackSet: false,
  baseResumeId: '',
  tailoredResumeId: '',
  jdAnalysis: null,
  materials: [],
  checklist: {},
  sourceOpenedAt: 0,
  appliedAt: 0,
})

const str = (v: unknown) => (typeof v === 'string' ? v : '')

export function parseStudio(raw: unknown, parseAnalysis: (r: unknown) => JdAnalysis | null): StudioState | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  const materials = Array.isArray(r.materials)
    ? r.materials.flatMap((m) =>
        m && typeof m.id === 'string' && (MATERIAL_TYPES as readonly unknown[]).includes(m.type)
          ? [
              {
                id: m.id,
                type: m.type as MaterialType,
                language: m.language === 'zh' ? 'zh' : 'en',
                content: str(m.content),
                status: m.status === 'confirmed' ? 'confirmed' : 'draft',
                rationale: str(m.rationale),
                question: str(m.question),
                engine: m.engine === 'demo' || m.engine === 'manual' ? m.engine : 'ai',
                editCount: Number(m.editCount) || 0,
                createdAt: Number(m.createdAt) || Date.now(),
                updatedAt: Number(m.updatedAt) || Date.now(),
              } satisfies ApplicationMaterial,
            ]
          : [],
      )
    : []
  const checklist = r.checklist && typeof r.checklist === 'object' ? (r.checklist as Record<string, unknown>) : {}
  return {
    language: r.language === 'en' || r.language === 'zh' ? r.language : '',
    languageSet: r.languageSet === true,
    trackId: str(r.trackId),
    trackSet: r.trackSet === true,
    baseResumeId: str(r.baseResumeId),
    tailoredResumeId: str(r.tailoredResumeId),
    jdAnalysis: parseAnalysis(r.jdAnalysis),
    materials,
    checklist: Object.fromEntries(CHECKLIST.filter((k) => checklist[k] === true).map((k) => [k, true])),
    sourceOpenedAt: Number(r.sourceOpenedAt) || 0,
    appliedAt: Number(r.appliedAt) || 0,
  }
}

export function parseJdAnalysis(raw: unknown): JdAnalysis | null {
  const parsed = JdAnalysisSchema.safeParse(raw)
  if (!parsed.success) return null
  const r = raw as Record<string, unknown>
  return { ...parsed.data, engine: r.engine === 'demo' ? 'demo' : 'ai', analyzedAt: Number(r.analyzedAt) || Date.now() }
}
