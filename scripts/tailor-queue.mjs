#!/usr/bin/env node
// Claude's scheduled run for one-tap apply without an API key. Works on a clone of the user's
// Cloud Sync data repository (each file in data/ is one stored key, as JSON).
//
//   node scripts/tailor-queue.mjs list <data-repo-dir>            → JSON tasks waiting to be tailored
//   node scripts/tailor-queue.mjs add  <data-repo-dir> <answers>  → checks the answers, appends them to data/claude-results.json
//
// Ids in the lines are position ids (summary, exp-0, exp-0-1, proj-1, skill-2…); answers use them as given.
// An answer is { jobId, requestedAt, language, baseResumeId, result } where result follows TailorSchema
// (src/lib/schemas.ts) and the rules in TAILOR_SYSTEM (src/lib/studioPrompts.ts). The app turns each
// answer into a tailored copy of that base résumé; base résumés are never changed.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [cmd, dir, answersPath] = process.argv.slice(2)
if (!['list', 'add'].includes(cmd) || !dir) {
  console.error('usage: tailor-queue.mjs list <data-dir> | add <data-dir> <answers.json>')
  process.exit(2)
}
const file = (key) => join(dir, 'data', `${encodeURIComponent(key)}.json`)
const read = (key, fallback) => (existsSync(file(key)) ? JSON.parse(readFileSync(file(key), 'utf8')) : fallback)

const jobs = read('v1', [])
const opportunities = read('opportunities', [])
const library = read('resume-library', { tracks: [], resumes: [] })
const facts = read('career-facts', { facts: [] })
const results = read('claude-results', [])

const isProtected = (u) => u.state === 'confirmed' || u.state === 'locked'
const SECTION = { experience: 'Experience', projects: 'Projects', education: 'Education' }
/** Same lines as tailorInputs() in src/lib/tailor.ts. */
function inputs(s) {
  const line = (u, where) => `[${u.id}] (${where}) ${u.text}${u.sourceFactIds?.length ? ` (facts: ${u.sourceFactIds.join(', ')})` : ''}`
  const editable = []
  const protectedUnits = []
  const push = (u, where) => u?.text?.trim() && (isProtected(u) ? protectedUnits : editable).push(line(u, where))
  push(s.summary, 'Summary')
  for (const k of ['experience', 'projects', 'education']) for (const e of s[k] ?? []) for (const u of e.units ?? []) push(u, `${SECTION[k]} · ${e.heading}`)
  for (const u of s.skills ?? []) push(u, 'Skills')
  return {
    editable,
    protectedUnits,
    entries: {
      experience: (s.experience ?? []).map((e) => `[${e.id}] ${[e.heading, e.subheading, e.dates].filter(Boolean).join(' — ')}`),
      projects: (s.projects ?? []).map((e) => `[${e.id}] ${[e.heading, e.subheading].filter(Boolean).join(' — ')}`),
    },
  }
}

const SHORT = { experience: 'exp', projects: 'proj', education: 'edu' }
/** Same as withPositionIds() in src/lib/autoApply.ts. */
const positional = (s) => ({
  ...s,
  summary: { ...s.summary, id: 'summary' },
  ...Object.fromEntries(['experience', 'projects', 'education'].map((k) => [k, (s[k] ?? []).map((e, i) => ({ ...e, id: `${SHORT[k]}-${i}`, units: (e.units ?? []).map((u, j) => ({ ...u, id: `${SHORT[k]}-${i}-${j}` })) }))])),
  skills: (s.skills ?? []).map((u, i) => ({ ...u, id: `skill-${i}` })),
})
/** As in makeTailoredCopy: in a new copy, lines confirmed on the base start as drafts; locked stays protected. */
const asCopy = (s) => {
  const d = (u) => (u.state === 'confirmed' ? { ...u, state: 'draft' } : u)
  return { ...s, summary: d(s.summary), skills: (s.skills ?? []).map(d), ...Object.fromEntries(['experience', 'projects', 'education'].map((k) => [k, (s[k] ?? []).map((e) => ({ ...e, units: (e.units ?? []).map(d) }))])) }
}
/** The lines the app saved with the request (the copy it will make, A4 content included), else the library text. */
const linesFor = (j, l, base) => j.autoApply.request.inputs?.[l] ?? (base ? inputs(positional(asCopy(base.sections))) : null)

const waiting = jobs.filter((j) => j.autoApply?.state === 'tailoring' && j.autoApply.tailorBy === 'claude' && j.autoApply.request?.langs?.length)
const answered = (j, l) => results.some((r) => r.jobId === j.id && r.requestedAt === j.autoApply.requestedAt && r.language === l)

if (cmd === 'list') {
  const tasks = waiting.flatMap((j) => {
    const opp = opportunities.find((o) => o.id === j.opportunityId)
    const jd = (opp?.jd || j.jd || '').trim()
    const langs = j.autoApply.request.langs.filter((l) => !answered(j, l))
    if (!langs.length) return []
    return [
      {
        jobId: j.id,
        requestedAt: j.autoApply.requestedAt,
        company: j.company,
        role: j.role,
        country: j.country || '',
        link: j.link,
        jd,
        languages: langs.map((l) => {
          const base = library.resumes.find((r) => r.id === j.autoApply.request.bases[l] && r.kind === 'base')
          const lines = linesFor(j, l, base)
          return base && lines ? { language: l, baseResumeId: base.id, trackName: library.tracks.find((t) => t.id === base.trackId)?.name ?? '', ...lines } : { language: l, error: 'base résumé not found' }
        }),
      },
    ]
  })
  // The Experience Bank: confirmed facts the résumé may draw on (never invent beyond them).
  const factLines = (facts.facts ?? []).map((f) => `[${f.id}] (${f.category}${f.subject ? ` · ${f.subject}` : ''}) ${f.text}`)
  console.log(JSON.stringify({ tasks, facts: factLines }, null, 2))
} else {
  const answers = JSON.parse(readFileSync(answersPath, 'utf8'))
  const out = []
  for (const a of answers) {
    const j = waiting.find((x) => x.id === a.jobId && x.autoApply.requestedAt === a.requestedAt)
    const base = library.resumes.find((r) => r.id === a.baseResumeId && r.kind === 'base')
    if (!j || !base || !['en', 'zh'].includes(a.language)) {
      console.error(`skip ${a.jobId} ${a.language}: no waiting request or base`)
      continue
    }
    const { editable } = linesFor(j, a.language, base)
    const editableIds = new Set(editable.map((l) => l.slice(1, l.indexOf(']'))))
    const r = a.result ?? {}
    const rewrites = (r.rewrites ?? []).filter((w) => editableIds.has(w.unitId) && typeof w.text === 'string' && w.text.trim())
    const dropped = (r.rewrites ?? []).length - rewrites.length
    if (dropped) console.error(`${a.jobId} ${a.language}: dropped ${dropped} rewrite(s) of protected or unknown units`)
    out.push({
      id: `${a.jobId}:${a.language}:${a.requestedAt}`,
      jobId: a.jobId,
      requestedAt: a.requestedAt,
      language: a.language,
      baseResumeId: base.id,
      result: {
        strategy: r.strategy ?? '',
        experienceOrder: r.experienceOrder ?? [],
        projectOrder: r.projectOrder ?? [],
        rewrites,
        deemphasize: [],
        missingFacts: [],
        // Whole entries between Projects and Experience, by position id (proj-0 → experience).
        sectionMoves: (r.sectionMoves ?? []).filter((m) => /^(proj|exp)-\d+$/.test(m.entryId) && ['experience', 'projects'].includes(m.to)).map((m) => ({ entryId: m.entryId, to: m.to, subheading: String(m.subheading ?? '') })),
      },
      createdAt: Date.now(),
    })
  }
  const kept = results.filter((r) => !out.some((o) => o.id === r.id)).slice(-100 + out.length)
  writeFileSync(file('claude-results'), JSON.stringify([...kept, ...out]))
  console.log(`added ${out.length} answer(s)`)
}
