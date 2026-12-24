// Prompts for Application Studio. One responsibility per prompt; each returns
// structured JSON through a strict submit tool. Context is pre-selected by the
// caller (relevant facts only, not the whole Career Brain).
import type {
  DraftUnitRequest,
  GoalBreakdownRequest,
  GoalParseRequest,
  FactDetectRequest,
  JdRequest,
  MaterialRequest,
  OptimizeRequest,
  ParseResumeRequest,
  ReplyLanguage,
  TailorRequest,
} from './schemas'

const block = (tag: string, body: string) => `<${tag}>\n${body.trim() || '(empty)'}\n</${tag}>`
const lines = (xs: string[]) => xs.join('\n')
const LANG: Record<ReplyLanguage, string> = { en: 'English', zh: 'Simplified Chinese (简体中文)' }

/** Shared by every task that writes about the candidate. */
const NO_FABRICATION = `Use only the Career Brain facts provided — they are the single source of truth about the candidate. Never invent or exaggerate: no new metrics, responsibilities, skills, titles, dates, company names or ownership the facts do not support. If something is not in the facts, treat it as unknown rather than as a weakness.`

/** Résumé-language conventions. Chinese and English are written independently — never translated from each other. */
export const WRITING_RULES: Record<'en' | 'zh', string> = {
  en: `Write natural professional English for a Singapore / Malaysia résumé, following the shared NUS, NTU and SMU career-office guidance. Start every bullet with an accurate action verb, then the action, then the result or purpose; put the strongest evidence first. Never use "Responsible for", "Assisted with", "Helped with" or "Involved in". Past tense for past roles, British spelling, no full stop at the end of bullets, no arrows, and no abbreviations an outside reader would not know (explain or replace terms like KOL/KOC, GMV, SOP). Match verbs to real ownership and say when a result belongs to a team. Use JD keywords only where truthful. In the summary, state that the candidate is Malaysian when the facts say so, with working languages and regional experience. Avoid literal translation and Chinglish.

Write the way a real person describes their own work: plain, specific and calm. No hype or buzzwords ("spearheaded", "leveraged", "synergy", "passionate", "dynamic", "cutting-edge", "results-driven", "game-changer", "seamlessly", "robust"), no self-praise without evidence ("excellent communication skills"), no dramatic framing, no em dashes, no lists of three adjectives. Prefer the simple accurate verb (Built, Ran, Wrote, Analysed, Worked with) and repeat it if it is the most accurate one. Keep every claim traceable to the facts: never upgrade "supported" to "led", "about 15" to "15", or a goal in the JD into something the candidate did.

Change as little as possible: if a bullet is already strong and relevant, do not include it in rewrites. Rewrite only when the emphasis, clarity or conventions above clearly improve it.`,
  zh: `用自然、专业的简体中文书写：简洁，按「职责 + 行动 + 结果」组织，归属清晰，使用国内招聘常用的表达。像本人平实地讲自己做过的事：不夸张、不堆砌形容词，不用「赋能」「抓手」「闭环」「深度参与」「极致」这类套话，不要一眼看出是 AI 写的。避免翻译腔和英文句式，避免空洞的套话。只写事实里有的内容，不把「协助」升级成「主导」。常见英文术语可保留原文（如 AI、LLM、API、GMV、SQL、FDE、TikTok Shop）。`,
}

export const JD_SYSTEM = `You analyse a job description for one candidate, evidence first.

For every strong or partial match, name the JD requirement and quote the Career Brain fact that supports it, with its id. List a requirement as a gap only when the facts clearly show it is not met; when the facts are simply silent, list it under unknowns instead. Recommend one of the given résumé tracks and an application language: roles outside mainland China default to English; for China decide from the JD's language and company context ("undecided" for genuinely mixed cases) — never assume China means Chinese. ${NO_FABRICATION}`

export function jdPrompt(req: JdRequest): string {
  const j = req.job
  return [
    block('profile_notes', req.profileNotes),
    block('career_facts', lines(req.facts)),
    block('resume_tracks', req.tracks.map((t) => `${t.id}: ${t.name} — ${t.description}`).join('\n')),
    block('job', `Title: ${j.title}\nCompany: ${j.company}\nRegion: ${j.market === 'cn' ? 'Mainland China' : 'International (outside mainland China)'}\nLocation: ${j.location}\nSource: ${j.source}`),
    block('job_description', j.jd),
    `Write the analysis text in ${LANG[req.language]}; keep JD keywords as written.`,
  ].join('\n\n')
}

export const TAILOR_SYSTEM = `You tailor one résumé to one job. You may reorder experiences and projects, rewrite editable bullets for clarity, relevance and keywords, point out low-relevance bullets the user may cut, and point out relevant facts not yet in the résumé.

Rewrite only the units listed as editable. Protected units (confirmed or locked by the user) are context only: never include them in rewrites. A rewrite must express the same facts as the original bullet and its linked facts — tailoring changes emphasis and wording, never substance. Keep the résumé's language. ${NO_FABRICATION}`

export function tailorPrompt(req: TailorRequest): string {
  return [
    block('career_facts', lines(req.facts)),
    block('job', `Title: ${req.job.title}\nCompany: ${req.job.company}`),
    block('job_description', req.job.jd),
    `Résumé track: ${req.trackName}\nRésumé language: ${LANG[req.resumeLanguage]}`,
    WRITING_RULES[req.resumeLanguage],
    block('experience_entries', lines(req.entries.experience)),
    block('project_entries', lines(req.entries.projects)),
    block('editable_units', lines(req.editable)),
    block('protected_units', lines(req.protectedUnits)),
    `Write strategy and reasons in ${LANG[req.language]}.`,
  ].join('\n\n')
}

export const OPTIMIZE_SYSTEM = `You improve the wording of one résumé section: clarity, concision, impact, structure, relevance, keywords, repetition, professionalism, and measurable evidence where the facts provide it. Keep the same facts and the same language. If the text is already strong, make minimal changes and say so. ${NO_FABRICATION}`

export function optimizePrompt(req: OptimizeRequest): string {
  return [
    `Section: ${req.section}`,
    WRITING_RULES[req.language],
    block('linked_facts', lines(req.facts)),
    req.job ? block('target_job', `${req.job.title}\n\n${req.job.jd}`) : '',
    block('current_text', req.text),
    `Write the reasons in ${LANG[req.language]}.`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

const MATERIAL_BRIEF: Record<string, string> = {
  boss_greeting: 'A BOSS直聘 greeting (打招呼). Follow the playbook rules exactly.',
  boss_followup: 'A short, polite BOSS直聘 follow-up for a recruiter who has not replied yet. Follow the playbook.',
  selling_points: 'Three to five key selling points for this role, one line each, each tied to a fact.',
  linkedin_recruiter: 'A LinkedIn message to a recruiter or hiring manager about this role. Follow the playbook.',
  linkedin_connection: 'A LinkedIn connection request note, under 300 characters. Follow the playbook.',
  application_intro: 'A short application introduction (3–5 sentences) for a job-board application form.',
  cover_letter: 'A concise cover letter (under 250 words, or under 400 Chinese characters) specific to this company and role.',
  screening_answer: 'An answer to the application question below, specific to this job and company. If a saved answer is given, reuse its facts and position rather than inventing new ones.',
  xiaohongshu_dm: 'A Xiaohongshu direct message to the person who posted the opportunity. Natural and friendly, not a formal application. Follow the playbook.',
  short_intro: 'A two- or three-sentence personal intro for informal outreach.',
  background_summary: 'A short summary of the candidate’s most relevant background, as a few bullet lines.',
  other: 'A short application message.',
}

export const MATERIAL_SYSTEM = `You draft one piece of application material for a job seeker to review, edit and send themselves. Make it specific to this exact job: say why the role is relevant and use only the one or two most relevant experiences. Sound like a real person, not a template. ${NO_FABRICATION}`

export function materialPrompt(req: MaterialRequest): string {
  return [
    `Material: ${MATERIAL_BRIEF[req.type] ?? MATERIAL_BRIEF.other}`,
    `Write it in ${LANG[req.materialLanguage]}. ${WRITING_RULES[req.materialLanguage]}`,
    req.playbook.length ? block('playbook_rules', req.playbook.map((p) => `- ${p}`).join('\n')) : '',
    req.question ? block('application_question', req.question) : '',
    req.savedAnswer ? block('saved_answer', req.savedAnswer) : '',
    block('profile_notes', req.profileNotes),
    block('career_facts', lines(req.facts)),
    block('selected_resume', req.resumeText),
    block('job', `Title: ${req.job.title}\nCompany: ${req.job.company}\nRegion: ${req.job.market === 'cn' ? 'Mainland China' : 'International (outside mainland China)'}`),
    block('job_description', req.job.jd),
    `Write the rationale in ${LANG[req.language]}.`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

export const FACT_SYSTEM = `You check whether a statement the user wrote contains new factual information about their career, compared with their existing Career Brain facts. Rephrasing, shortening or re-wording an existing fact is NOT new information. Only new experiences, projects, responsibilities, results, skills or credentials count. When it is new, restate it as one neutral, factual sentence without embellishment.`

export const factPrompt = (req: FactDetectRequest) =>
  [block('existing_facts', lines(req.facts)), block('statement', req.statement), `Write the fact and reason in the statement's language.`].join('\n\n')

export const EXTRACT_SYSTEM = `You turn a candidate's free-form profile notes into a list of atomic career facts: one claim per fact, neutral wording, no embellishment, keeping numbers, names and dates exactly as written. Group each fact under its company, project or school as the subject. Skip opinions and preferences.`

export const DRAFT_SYSTEM = `You write one résumé bullet from Career Brain facts, in the requested language, natively — compose it from the facts, do not translate any other résumé's wording. ${NO_FABRICATION}`

export const draftPrompt = (req: DraftUnitRequest) =>
  [`Section: ${req.section}`, `Résumé track: ${req.trackName}`, `Language: ${LANG[req.language]}`, WRITING_RULES[req.language], block('facts', lines(req.facts))].join('\n\n')

export const PARSE_SYSTEM = `You split a pasted résumé into structured sections without changing any wording: name, contact line, summary, experience/projects/education entries (heading = company/project/school, subheading = role/degree, dates, bullets), and skills lines. For each bullet, list the ids of the Career Brain facts it expresses, if any. Do not rewrite, translate or add anything.`

export const parsePrompt = (req: ParseResumeRequest) => [block('career_facts', lines(req.facts)), block('resume_text', req.text)].join('\n\n')

// --- Sprint 4: Goals ---------------------------------------------------------

export const GOAL_SYSTEM = `You turn a job seeker's sentence into one structured career goal. Only use what the sentence says: do not invent numbers, deadlines, markets or roles.

Types: "quantity" (a count, e.g. 30 applications), "milestone" (a deliverable, e.g. launch a website), "learning" (a skill or topic). For application counts use progressSource "applications_applied"; for reviewing opportunities "opportunities_reviewed"; for finishing a résumé "resume_finalized"; for interview practice sessions "interview_practice_sessions"; for reviewing real interviews "interview_reviews"; for preparing interview stories "stories_prepared"; otherwise "none". Resolve relative dates against today's date: "before October 15" → that date; "this week" → the coming Sunday; "this month" → the last day of the month; "before November" → the last day of October. Leave deadline empty if no date is given.`

export const goalPrompt = (req: GoalParseRequest) =>
  [`Today: ${req.today}`, block('sentence', req.text), `Write the title and description in ${LANG[req.language]}.`].join('\n\n')

export const BREAKDOWN_SYSTEM = `You suggest checkpoints for one career goal (job search, résumé, portfolio, project, website or learning). Give 4–7 concrete, ordered checkpoints a person can tick off. Keep each under 8 words. No dates, no generic productivity advice.`

export const breakdownPrompt = (req: GoalBreakdownRequest) =>
  [block('goal', `${req.title}\n${req.description}\nType: ${req.type} · Category: ${req.category}`), `Write the checkpoints in ${LANG[req.language]}.`].join('\n\n')

// --- Sprint 6A: Application Assistant ---------------------------------------------

export const APPLICATION_SYSTEM = `You draft answers to open-ended questions on one job application form, for the candidate to review, edit and insert themselves. Use only the confirmed facts, stories and saved notes given — never invent experience, numbers, ownership, dates or skills; where something would help but is unknown, leave a [placeholder] and list it. Answer each question directly, connect it to this role, and respect the length limit. Do not answer salary, visa or work-authorization, legal declaration or demographic questions: return empty text and say the user must answer it. Write natural application language, not a translation.`

export function applicationPrompt(r: import('./schemas').ApplicationAnswersRequest): string {
  return [
    block('job', `${r.job.role} at ${r.job.company}`),
    block('job_description', r.job.jd.slice(0, 5000)),
    block('career_facts', lines(r.facts)),
    block('stories', lines(r.stories)),
    block('saved_answer_notes', lines(r.savedAnswers)),
    block('questions', r.questions.map((q) => `[${q.id}] ${q.question}${q.maxLength ? ` (max ${q.maxLength} characters)` : ''}`).join('\n')),
    `Write the answers in ${LANG[r.language]}.`,
  ].join('\n\n')
}
