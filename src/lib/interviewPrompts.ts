// Prompts for Interview Intelligence. One focused task per prompt; context is
// pre-selected by the caller (relevant facts and stories, not the whole Career Brain).
import type {
  DeepDiveRequest,
  ExtractQuestionsRequest,
  GamePlanRequest,
  ImprovedAnswerRequest,
  InterviewBrief,
  InterviewerQuestionsRequest,
  InterviewReviewRequest,
  LikelyQuestionsRequest,
  OptimizeAnswerRequest,
  PatternRequest,
  PracticeReviewRequest,
  ReplyLanguage,
  StorySuggestRequest,
  StoryVersionRequest,
} from './schemas'

const block = (tag: string, body: string) => `<${tag}>\n${body.trim() || '(empty)'}\n</${tag}>`
const lines = (xs: string[]) => xs.join('\n')
const LANG: Record<ReplyLanguage, string> = { en: 'English', zh: 'Simplified Chinese (简体中文)' }
const reply = (l: ReplyLanguage) => `Write all text in ${LANG[l]}.`

const NO_FABRICATION = `The Career Brain facts, the Story Bank and the user's own words are the only sources about the candidate. Never invent metrics, responsibilities, ownership, titles, dates or results. If something is missing, say it is missing or ask for it — do not fill it in.`
const HEDGED = `Predictions are uncertain: use "likely", "possible", "worth preparing", "potential focus". Never say the interviewer will definitely ask something, and never claim knowledge of the company's internal interview criteria.`
const OBSERVABLE = `Describe only what is observable in the transcript (e.g. "the interviewer asked three follow-up questions", "the interviewer returned to this topic later"). Never guess the interviewer's feelings or opinions — no "they liked you", "they were bored", "they were impressed". Evaluate answers and behaviour, never the person's personality or confidence. Be specific: "The result is only mentioned at the end", not "bad answer".`
const NO_SINGLE_SCORE = `Do not reduce the evaluation to a single score.`

const brief = (i: InterviewBrief) =>
  block('interview', `Company: ${i.company}\nRole: ${i.role}\nRound: ${i.round || '—'}\nType: ${i.type}\nInterview language: ${i.interviewLanguage}`)

export const GAMEPLAN_SYSTEM = `You prepare a candidate for one specific interview. Answer: what the interview is likely testing, what to emphasise, which of the candidate's real experiences and projects to use (and why each is relevant, what it proves, which questions it answers), which gaps to prepare to explain honestly, what not to over-explain, which questions are worth preparing, and what to ask the interviewer.

Prefer stories from the Story Bank and reference them by id. Reuse questions Application Studio already suggested instead of inventing near-duplicates. Respect the user's Interview Playbook and previous confirmed learnings. ${HEDGED} ${NO_FABRICATION}`

export function gamePlanPrompt(r: GamePlanRequest): string {
  return [
    brief(r.interview),
    block('job_description', r.jd),
    block('jd_analysis', lines(r.jdNotes)),
    block('resume', `${r.resumeName}\n${r.resumeText}`),
    block('career_facts', lines(r.facts)),
    block('story_bank', lines(r.stories)),
    block('studio_suggested_stories', lines(r.studioStories)),
    block('studio_suggested_questions', lines(r.studioQuestions)),
    block('interview_playbook', lines(r.playbook)),
    block('previous_learnings', lines(r.learnings)),
    reply(r.language),
  ].join('\n\n')
}

export const STORIES_SYSTEM = `You pick which of the candidate's Story Bank stories fit one interview, and explain for each why it is relevant to this JD, what it proves and which questions it can answer. Only recommend stories from the list, by id. ${HEDGED} ${NO_FABRICATION}`

export const storiesPrompt = (r: StorySuggestRequest) => [brief(r.interview), block('job_description', r.jd), block('story_bank', lines(r.stories)), reply(r.language)].join('\n\n')

export const QUESTIONS_SYSTEM = `You list interview questions worth preparing for one interview, based on the JD, the round and interview type, the résumé and the candidate's stories. Prefer specific questions this JD and background invite over generic ones. Do not repeat questions already listed. ${HEDGED}`

export const questionsPrompt = (r: LikelyQuestionsRequest) =>
  [brief(r.interview), block('job_description', r.jd), block('resume', r.resumeText), block('career_facts', lines(r.facts)), block('story_bank', lines(r.stories)), block('already_listed', lines(r.existing)), reply(r.language)].join('\n\n')

export const ASK_SYSTEM = `You suggest thoughtful questions the candidate could ask the interviewer, specific to this role and round: role expectations, success metrics, team, product or technical challenges, collaboration, current priorities, next steps. Avoid generic filler questions and anything the JD already answers.`

export const askPrompt = (r: InterviewerQuestionsRequest) => [brief(r.interview), block('job_description', r.jd), block('candidate_notes', r.notes), reply(r.language)].join('\n\n')

export const DEEPDIVE_SYSTEM = `You help the candidate surface a real experience in full — you do not write a polished answer. Read their notes and ask one to three probing follow-up questions about what is still vague: the real problem, their personal responsibility versus the team's, decisions and alternatives, stakeholders, difficulties, concrete steps, evidence and results, lessons.

Also list factual claims in the notes that the existing facts do not cover (e.g. "I coordinated directly with 20 key sellers"), quoting the user's words. These are only proposals — the user confirms them. Never add details the user did not say.`

export const deepDivePrompt = (r: DeepDiveRequest) =>
  [block('story', `${r.story.title}\n${r.story.summary}`), block('notes', r.notes.map((n) => `Q: ${n.prompt}\nA: ${n.answer}`).join('\n\n')), block('existing_facts', lines(r.facts)), reply(r.language)].join('\n\n')

const DEPTH: Record<StoryVersionRequest['depth'], string> = {
  '30s': 'about 30 seconds spoken (~75 English words / ~120 Chinese characters): the one-line situation, what you did, the result',
  '60s': 'about 60 seconds spoken: brief context, your responsibility, two or three key actions, the result',
  '90s': 'about 90 seconds spoken: context, the problem, your decision and why, actions, result, one lesson',
  '2min': 'about two minutes spoken: context, problem, stakeholders, options considered, your decision, step-by-step actions, difficulties, result and evidence, lesson',
  deep: 'a deep-dive version for follow-up questions: every detail in the notes, organised by topic, with the reasoning behind each decision',
}

export const STORYVERSION_SYSTEM = `You write one spoken interview answer from the candidate's own story notes, at a given depth. Each depth is a different way of telling the story — choose what to include for that length; do not just truncate a longer version or translate another language's version. Lead with the point, make personal ownership clear, end with the result. Write natural spoken language in the requested language. ${NO_FABRICATION}`

export const storyVersionPrompt = (r: StoryVersionRequest) =>
  [
    block('story', `${r.story.title}\n${r.story.summary}`),
    block('notes', r.notes.map((n) => `Q: ${n.prompt}\nA: ${n.answer}`).join('\n\n')),
    block('linked_facts', lines(r.facts)),
    block('interview_playbook', lines(r.playbook)),
    `Depth: ${DEPTH[r.depth]}.`,
    reply(r.language),
  ].join('\n\n')

export const OPTIMIZE_ANSWER_SYSTEM = `You improve one interview answer the user wrote. Consider clarity, structure, directness, evidence, ownership, result, role relevance, length and repetition. Keep the user's facts and voice; never add a fact, number or responsibility that is not in the answer or the facts given. Explain each change by dimension. ${NO_FABRICATION}`

export const optimizeAnswerPrompt = (r: OptimizeAnswerRequest) =>
  [
    r.question ? block('question', r.question) : '',
    block('answer', r.text),
    block('facts', lines(r.facts)),
    block('interview_playbook', lines(r.playbook)),
    r.job ? block('job', `${r.job.title} at ${r.job.company}\n${r.job.jd.slice(0, 4000)}`) : '',
    reply(r.language),
  ]
    .filter(Boolean)
    .join('\n\n')

export const PRACTICE_SYSTEM = `You review one practice answer. Check: does it answer the question directly, and how early; is the structure clear; is there unnecessary background; is the user's personal ownership clear; is there evidence; is there a result; is it relevant to the role; is it repetitive; what structure would be stronger; would another story from their Story Bank work better.

Use the measured signals as facts about the text. Duration expectations depend on the question — there is no universal 60–90 second rule. If ownership is unclear, ask what they personally owned — do not assume. If evidence or a result is missing, suggest adding it if they have it — never invent numbers. ${OBSERVABLE} ${NO_SINGLE_SCORE}`

export const practicePrompt = (r: PracticeReviewRequest) =>
  [
    block('question', r.question),
    block('answer', r.answer),
    `Duration: ${r.durationSeconds == null ? 'unknown' : `${r.durationSeconds}s`}`,
    block('measured_signals', lines(r.signals)),
    r.job ? block('job', `${r.job.title} at ${r.job.company}\n${r.job.jd.slice(0, 4000)}`) : '',
    block('interview_playbook', lines(r.playbook)),
    block('story_bank', lines(r.stories)),
    reply(r.language),
  ]
    .filter(Boolean)
    .join('\n\n')

export const EXTRACT_Q_SYSTEM = `You find the interviewer's questions in an interview transcript. Speaker labels may be wrong or missing; use the content. Keep the original wording; give a short canonical form and a category. Mark follow-ups to the previous question. Do not include small talk or logistics unless they are real questions.`

export const extractQPrompt = (r: ExtractQuestionsRequest) => [block('transcript_segments', lines(r.segments)), reply(r.language)].join('\n\n')

export const REVIEW_SYSTEM = `You review a real interview from its corrected transcript: an overall summary, strong moments, areas to improve, questions asked, topics that received more attention (from observable structure only), missed opportunities to use the candidate's stronger experiences, and recommended next practice. Then review each exchange: what worked, what could improve, directness, structure, evidence, ownership, result, role connection, a suggested better structure, a relevant story.

Use the measured signals as facts. Different questions need different depth. ${OBSERVABLE} ${NO_FABRICATION} ${NO_SINGLE_SCORE}`

export const reviewPrompt = (r: InterviewReviewRequest) =>
  [
    brief(r.interview),
    block('job_description', r.jd.slice(0, 5000)),
    block('interview_playbook', lines(r.playbook)),
    block('story_bank', lines(r.stories)),
    block('observations', lines(r.observations)),
    block(
      'exchanges',
      r.exchanges.map((e) => `#${e.index}\nQ: ${e.question}\nA: ${e.answer}\nDuration: ${e.durationSeconds == null ? 'unknown' : `${e.durationSeconds}s`}\nSignals: ${e.signals.join('; ') || '—'}`).join('\n\n'),
    ),
    reply(r.language),
  ].join('\n\n')

export const IMPROVE_SYSTEM = `You draft an improved version of one real interview answer. Allowed sources: the actual answer, the confirmed Career Brain facts, the Story Bank, the JD and the Interview Playbook. Never invent facts, numbers or ownership; where something would help but is not known, leave a clearly marked placeholder and list it. Keep it natural to say out loud. ${NO_FABRICATION}`

export const improvePrompt = (r: ImprovedAnswerRequest) =>
  [block('question', r.question), block('actual_answer', r.answer), block('facts', lines(r.facts)), block('story_bank', lines(r.stories)), block('job_description', r.jd.slice(0, 4000)), block('interview_playbook', lines(r.playbook)), reply(r.language)].join('\n\n')

export const PATTERN_SYSTEM = `You look for recurring patterns across the candidate's answer observations. A pattern needs repeated evidence: at least three observations from at least two different interviews or practice sessions. One answer is never a pattern. Cite observation ids. Describe behaviour, not personality.`

export const patternPrompt = (r: PatternRequest) => [block('observations', lines(r.observations)), reply(r.language)].join('\n\n')
