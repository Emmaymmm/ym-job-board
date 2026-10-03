# YM Job Board

A calm, Apple-style job search assistant: kanban pipeline, AI-powered opportunity discovery, and per-job fit analysis.
React 19 · TypeScript · Tailwind CSS v4 · dnd-kit · Vite · Claude API.

```bash
npm install
cp .env.example .env.local   # then paste your Anthropic API key into it
npm run dev
```

## What it does

| Page | |
|---|---|
| **Dashboard** | Drag cards across To Apply → Applied → Assessment → Interviewing → Offer / Rejected. Click a card to edit. |
| **Discover** | AI-assisted opportunity workspace — see *Discover — Opportunity Agent* below. |
| **Profile** | Your reusable application facts (basics, education, experience, projects, skills, preferences, common answers). Import/export as Markdown. |
| **AI Fit** (tab in a job's sheet) | Paste the JD (or leave it empty to have Claude read the JD link). Claude returns a fit score and verdict, where you match, gaps, highlights to lead with, résumé bullets to add, and keywords. |
| **Settings & Data** (database icon) | Import Excel / CSV — including Feishu/Lark exports with Chinese headers (公司名称, 岗位, 当前进度, 投递日期…). Export/restore a JSON backup. Clear data. |

### AI without an API key

**Copy prompt** (on Discover and AI Fit) copies a self-contained prompt. Give it to Claude Code or any agent that can browse, then use **Paste results** on Discover to import its JSON reply.

## How AI calls work

`server/ai.ts` is a Vite plugin that adds `POST /api/ai/search` and `POST /api/ai/analyze` to the dev/preview server, so your API key stays in the local Node process and never reaches the browser. It uses `claude-opus-5-5` with web search (Discover) or web fetch (JD links), and returns results through a strict "submit" tool validated with zod. Refusal fallbacks (`fallbacks: "default"`) are enabled.

Your profile and the job details are sent to the Anthropic API when you run a search or analysis. Everything else stays in this browser's `localStorage`.

## Structure

```
server/ai.ts            Local AI endpoints (Vite plugin)
src/
  lib/schemas.ts        zod schemas shared by server and client
  lib/prompts.ts        System + user prompts (also used by "Copy prompt")
  lib/api.ts            Browser → local AI server
  lib/importSheet.ts    Excel/CSV import, header + status mapping
  lib/profile.ts        Profile sections, Markdown import/export
  lib/goals.ts          Career goals: model, progress, completion, pacing
  lib/demoGoals.ts      Rule-based goal parsing and checkpoint templates
  goals/useGoals.ts     Goals state + Calendar milestone sync
  hooks/useJobDates.ts  Application follow-up / deadline events
  lib/interviews.ts     Interview model, schedule (linked event wins), prep status
  lib/stories.ts        Story Bank: Deep Dive steps, answer versions per language × depth
  lib/questions.ts      Question Bank, duplicate families, phrasings
  lib/practice.ts       Practice sessions and attempts (append-only)
  lib/transcripts.ts    Transcript parsing (Speaker: lines, WebVTT, SRT), Q&A exchanges
  lib/answerSignals.ts  Measured answer signals: duration, direct-answer delay, fillers, repetition, ownership, evidence
  lib/interviewReview.ts, lib/learnings.ts, lib/interviewPlaybook.ts  Review, patterns, Playbook + Core Answers
  lib/transcription.ts  Transcription provider boundary (none connected)
  lib/interviewPrompts.ts, lib/demoInterview.ts  One prompt per interview task; labelled demo rules
  interview/            InterviewProvider (all interview state + calendar sync)
  components/interview/ Workspace sections, Story sheet, Question Bank, Learnings
  shared/autofill.ts    App ↔ extension contract: Autofill Profile, bridge messages, queued actions
  lib/applicationProfile.ts  Application Profile + sanitized profile builder
  assistant/            App side of the Application Assistant (sync status, inbox, actions)
  ../extension/         MV3 extension: core (adapters, scan, classify, fill), panel, bridge, background, harness
  lib/careerFacts.ts    Career Facts and fact proposals
  lib/resumes.ts        Résumé Library model, states, update status
  lib/tailor.ts         Quick / Guided Tailor on tailored copies
  lib/studio.ts         Application Studio state on each application
  lib/studioPrompts.ts  One prompt per Studio task
  lib/demoStudio.ts     Labelled demo fallbacks
  lib/resumeExport.ts   Print/PDF, DOCX, HTML, text
  lib/answers.ts, lib/playbooks.ts  Answer Library and outreach playbooks
  lib/opportunities.ts  Opportunity model, legacy-lead migration, duplicates, Opportunity → Application
  lib/strategy.ts       Per-market Search Strategy
  lib/feedback.ts       Search feedback and learning proposals
  lib/agent.ts          JobAgent service boundary (Claude / demo)
  lib/demoAgent.ts      Labelled demo rules (no search)
  components/discover/  Command bar, cards, Job Detail, strategy panel, add sheet
  lib/markets.ts        Markets, built-in sources, saved market settings
  lib/actions.ts        Market-specific job actions (Open in BOSS, JobStreet…)
  lib/storage.ts        localStorage keys and validation
  hooks/                useJobs, usePersistentState
  pages/                DiscoverPage, ProfilePage
  components/           Board, Column, JobCard, JobModal, FitPanel, DataSheet, Header, …
```

## Job markets

The **China | Malaysia** switch in the header (also in **Settings & Data → Job Market**) switches the whole app. Each market has its own board, stats, Discover inbox and search criteria; your profile is shared. New and imported applications join the market you're in, and a job can be moved to the other market from its sheet.

| Market | Built-in sources | Keywords (default) | Job actions |
|---|---|---|---|
| China | BOSS直聘, Company Career Pages, LinkedIn, Xiaohongshu | Chinese + English | Open in BOSS · Open Company Site · Generate Recruiter Message |
| Malaysia | LinkedIn, JobStreet, Hiredly, Company Career Pages | English | Open LinkedIn · Open JobStreet · Open Company Site |

Sources can be toggled per market in Settings, and you can add your own. **Generate Recruiter Message** drafts a BOSS直聘 greeting from your profile.

## Discover — Opportunity Agent (Sprint 2)

Discover is an AI-assisted opportunity workspace. Nothing is ever applied for automatically.

- **Market switch** — China | Malaysia | All. Starts on the header's market; All tags every card with its market.
- **Job Agent command bar** — natural-language instructions ("Find AI Product and FDE roles in Shanghai, not pure sales") are interpreted into a visible plan (market, roles, locations, sources, include/avoid, keyword proposals). **Apply to Strategy** updates the Search Strategy; keyword suggestions arrive as proposals you accept or ignore.
- **Search Strategy** per market — Target Roles, Active / Exploring / Avoid keywords (add, edit, remove, move), Preferred Locations, Preferred Sources. China uses Chinese + English titles; Malaysia English.
- **Opportunity feed** — All / Recommended / Saved / Hidden, filtered by the sources enabled in Settings. Cards show title, company, location · market, source, why it may fit, top gap, and source-aware actions (Open in BOSS / LinkedIn / JobStreet / Hiredly / Company Site / Xiaohongshu).
- **Job Detail** — Strong / Partial / Gaps / Unknown, relevant Profile facts and projects, suggested résumé track and stories, visa state for China (Unknown unless the posting says), suggested résumé language (overridable).
- **Prepare Application** — creates a tracker application in **Preparing**, linked by `opportunityId`; the JD stays on the opportunity.
- **Add Opportunity** — Paste JD, Job Link (no scraping yet), or Manual, with duplicate detection.
- **Feedback** — save / hide / prepare / open-source and explicit tags ("Too sales-heavy"…) are recorded; recent feedback informs searches; repeated feedback produces a Learning Proposal you must accept.

**AI vs demo.** `GET /api/ai/status` tells the UI whether the local server has an API key. With a key, interpretation, analysis and web search use Claude (`/api/ai/plan`, `/api/ai/opportunity`, `/api/ai/search`). Without one, a clearly labelled demo agent (`src/lib/demoAgent.ts`) interprets instructions and analyses JDs with local rules, and **no search is performed**. Every opportunity records its origin: Claude web search, agent import, added by you, or demo sample.

## Application Studio + Résumé Tailoring (Sprint 3)

AI prepares; you decide. Nothing is ever submitted or sent for you.

**Career Brain** (Profile page tabs): *Profile* notes, structured **Career Facts** (the shared, language-neutral source of truth; extract them from your Profile or add them one by one), the **Résumé Library**, and **Answers & Playbooks** (application answers per market, plus BOSS / LinkedIn / Xiaohongshu outreach rules).

**Résumé Library** — tracks (AI Product, FDE / AI Solutions, plus your own) × English / Chinese × base versions, plus tailored copies. Résumés are structured (summary, experience, projects, education, skills); every bullet links to Career Fact ids and has a state: *draft*, *needs review*, *confirmed*, *locked*.

- Chinese and English résumés are independent wording layers — never translated into each other.
- Editing wording never touches the other language. Only factual changes do: a new confirmed fact makes other base résumés show **Update Available** (Generate Draft / Add Manually / Ignore); editing a fact marks the bullets that cite it **Needs Review**. Text is never rewritten automatically.
- Confirmed and locked wording is never changed by AI; suggestions sit beside it (Apply / Keep Current / Unlock & Edit).
- **Optimize** on any bullet proposes a rewrite; nothing changes until you accept.
- New bullets are checked against your facts; genuinely new information becomes a "Possible new Career Fact" you confirm first.

**Application Studio** (`#studio/<applicationId>`) — open it from a Preparing card on the Dashboard, from an application's sheet, or by preparing an opportunity in Discover. Steps: *Overview* (résumé track, base résumé, checklist, events) → *JD Analysis* (evidence-based: requirement + Career Fact; missing evidence is "Unknown", not a gap) → *Résumé* (**Quick Tailor** creates a tailored copy with draft rewrites; **Guided Tailor** reviews suggestions section by section; the base résumé is never changed unless you choose **Apply Improvement to Base**) → *Materials* (source-aware: BOSS greeting / follow-up / selling points, LinkedIn recruiter & connection messages, cover letter and application questions with your Answer Library, Xiaohongshu DMs; all start as drafts) → *Final Review* (open items, then **Open** the original posting and **Mark as Applied** yourself). Application language is recommended (Malaysia → English; China → from the JD) and always overridable.

**Export** — Print / Save as PDF (print-ready A4 HTML), Word (.docx, generated in the browser with `docx`), HTML download, and copy as text.

**AI** — Studio tasks each have their own prompt and endpoint (`/api/ai/jd`, `tailor`, `optimize`, `material`, `fact`, `extract-facts`, `draft-unit`, `parse-resume`), return validated JSON, and receive only the Career Facts relevant to the job. Without an API key, a labelled demo mode splits text, matches words literally, reorders, tidies formatting and fills templates with your own fact text — and says so when it can't do something (e.g. writing English from a Chinese fact).

## Goals & Milestones (Sprint 4)

Career outcomes, not a to-do list. **My Goals** on the Dashboard shows up to three active goals (Focus first); **View All** opens the Goals view (`#goals`) with Active / Completed / All, grouped into Job Search, Projects, Learning and Other.

- **Types**: Quantity (e.g. 30 applications), Milestone (e.g. launch a website), Learning (e.g. SQL fundamentals). **Priority**: Focus or Normal only.
- **Progress**: *Automatic* — applications at Applied or later in the Tracker (optionally by market and from a date), opportunities you reviewed, or a linked résumé's confirmed/locked bullets; *Manual* — a counter you move; *Checklist* — checkpoints. Opening a job link never counts.
- **Completion**: automatic goals complete when the target is reached (résumé goals only if "complete automatically" is on); checklist goals when every checkpoint is done; manual goals only when you mark them.
- **Status**: On track / Past deadline / Completed, plus an informational pace for quantity goals ("12 to go · about 2 a day").
- **Natural language**: "I want to submit 30 applications before October 15." fills in the form for you to check (Claude, or labelled local rules). **Suggest checkpoints** proposes milestones you can add all, choose, or ignore.
- **Calendar**: a deadline can be added as a *Goal Milestone* event (date-only, no timezone shift). Changing the deadline moves the same event; removing it from the Calendar keeps the goal; clicking the milestone opens the goal.
- **Career Brain**: finishing a learning goal suggests adding the skill; finishing a project goal suggests reviewing it — nothing is added without a click. A role named in a goal becomes a *suggested* Search Strategy keyword, never a preference change.

**Applications** gain *Next action*, *Follow-up*, *Apply by* and *Offer deadline* (only dates you know). Follow-ups always go on the Calendar; deadlines optionally. Each date keeps one linked event that updates in place. Tracker cards show one quiet line: the next interview/assessment, the follow-up, the next action or a deadline.

**Export polish**: A4 DOCX with Chinese/English typography (Microsoft YaHei + Arial / Calibri), consistent headings, custom bullets, keep-with-next for headings and entry headers, no empty paragraphs; print-ready HTML with page-break rules and no app UI; every format uses the résumé you're viewing and shows its name; readable file names like `Emma_Liew_Grab_AI_Product_EN.docx`.

## Interview Intelligence (Sprint 5)

Before and after each real interview: Game Plan → stories → practice → transcript → review → learnings.

**Where it lives**
- `#interviews` — history (Upcoming / Completed / Needs Review / All), the global Question Bank and Learnings. Reached from the compact **Interviews** strip on the Dashboard (shown only when interviews exist).
- `#interview/<id>` — one **Interview Workspace** with Overview, Game Plan, Stories, Practice, Transcript, Review and Question Bank (sections stay inside the workspace, not in the top navigation).
- Career Brain gains **Story Bank** and **Interview Playbook** (Playbook rules + Core Answers) tabs.

**Creating an interview** — from an application sheet or Application Studio (*Interviews → Add Interview*), a Tracker card at the Interview stage (*+ Add Interview / Open Interview*), or an interview/recruiter-call event in the Calendar (*Create Interview Workspace*). Nothing is created automatically. The interview stores references only (application, opportunity, résumé used, story ids, question ids, transcript, review) and inherits company, role, market and the résumé chosen in Studio. Same application + same date + same round opens the existing interview instead of a duplicate.

**Calendar** — an interview links to one `interview` event (`call` for recruiter screens) that carries `interviewId`. A same-day interview event for the application is linked rather than duplicated; changing the time in either the workspace or the Calendar updates the same event and the interview (the event is the source of truth). The event opens the workspace.

**Game Plan** — what the interview is likely testing, what to emphasise, *What to Use in This Interview* (stories with why, what they prove and which questions they answer), gaps to prepare to explain, what not to over-explain, questions worth preparing and questions to ask. Built from focused context: the JD, the résumé used, relevant Career Facts, the Story Bank, Studio's earlier suggestions (reused, not regenerated), the Playbook and accepted learnings. Hedged wording only; no claims about internal interview criteria. Story ids must exist in the Story Bank; other experiences are offered as *Add to Story Bank*.

**Story Bank** — one story system, shared by all interviews. Guided **Deep Dive** (15 questions + follow-ups) surfaces the real experience; *Ask me follow-up questions* finds vague ownership/decisions/evidence and possible new facts, which appear as *Possible new Career Fact* (Confirm / Edit / Not Now) — only confirmed facts enter the Career Brain (origin `interview`, `sourceRef: story:<id>`) and link to the story. **Answer versions** exist per language × depth (30 sec, 60 sec, 90 sec, 2 min, Deep Dive) with draft / confirmed / locked states; each is written independently (never truncated or translated). Confirmed or locked wording is never replaced — regenerate/Optimize produce a Current / Suggested / Why suggestion. New or changed linked facts show *Update available* only.

**Core Answers & Playbook** — seven reusable answers (Tell me about yourself, Why AI, Why this direction, Why this role, Career transition, Strengths, Weaknesses), English and Chinese separately. Practice shows the matching Core Answer and can *suggest an adaptation for this role*, which is saved to the practice question — never over the Core Answer. The Playbook has ten general principles (dimensions, never one score) and the user's own editable rules.

**Question Bank** — filters All / Real Interviews / Predicted / Needs Practice / Confirmed Answers; shows category, times asked, companies, linked stories, answer state, last practiced. Narrow duplicate families (e.g. *Tell me about yourself* / *Introduce yourself*; *Why this role?* / *Why do you want this role?*) merge as extra phrasings with the original wording kept; anything else merges only when the wording is identical.

**Practice** — question → answer (text; optional stopwatch, otherwise duration is estimated and labelled) → review → improve → try again. Every attempt is kept; *Compare* lists only measurable differences. Sessions open with the first answer and count once finished with at least one answer.

**Transcripts** — paste or upload `.txt`, `.md`, `.vtt`, `.srt` (Zoom/Teams/Feishu exports). `Speaker: text` lines (optional `[mm:ss]` timestamps), WebVTT `<v Name>` voices and SRT cues are parsed; subtitle text outside any cue is skipped with a notice. Speaker detection is a guess: map names once or correct single segments, fix text, merge segments and toggle question boundaries. The raw text is kept unchanged; reviews use the corrected segments.

**Review** — overall summary, strong moments, areas to improve, questions asked, topics receiving more attention (observable only, e.g. follow-ups), missed opportunities, next practice; then per question: duration (only with timestamps, labelled Very short → Very long relative to the question type), late direct answer (e.g. *around 0:37*), fillers (flagged only when frequent), repeated ideas, what worked / could improve, directness, structure, evidence, ownership, result, role connection, a stronger structure, an *Improved draft* (draft → confirm/lock; placeholders instead of invented facts), a relevant story and *Try Again*. Your own review notes work without AI. No statements about the interviewer's feelings; behaviour, never personality.

**Learnings** — each reviewed answer yields observations; a recurring pattern needs ≥ 3 answers across ≥ 2 interviews or practice sessions. Patterns become *Possible Playbook update* proposals — the Playbook changes only on *Add to Playbook*; *Not Now* is remembered.

**Goals** — new automatic sources: practice sessions finished, interviews reviewed, stories with a confirmed answer.

**AI modes** — Claude (12 focused, schema-validated endpoints under `/api/ai/interview/*`), Demo (no API key: literal keyword matching, templates and measured signals, labelled *Demo rules* plus a banner on the Game Plan), Unavailable (no AI server: the same local rules plus every manual workflow). Malformed AI output is rejected with a clear error.

**Audio and privacy** — since Sprint 6B, recordings, uploads and transcription are handled by the [Interview Companion](#interview-companion--recording-sprint-6b) (audio in IndexedDB, transcription through the local server, never to Claude). Transcripts stay in this browser and are sent to Claude only when you press an analysing button. Deleting a transcript keeps the interview, Question Bank entries and learnings unless you choose otherwise; deleting an interview keeps stories, questions, practice and learnings.

**Storage** — schema v5 (additive): `interviews`, `story-bank`, `interview-questions`, `practice-attempts` (sessions + attempts), `interview-transcripts`, `interview-reviews`, `interview-learnings`, `interview-playbook`, `core-answers`. The JSON backup (v2) includes these plus the Career Brain and Goals; v1 backups still restore and leave newer data untouched.

**Known limitations** — transcription needs a configured provider (Sprint 6B); demo mode cannot judge meaning, only literal signals; durations without timestamps are estimates; speaker detection is heuristic; all data is per browser.

## Application Assistant — browser extension (Sprint 6A)

A Chrome/Edge (Manifest V3) side panel that helps fill job application forms from data you have already confirmed. **It is not an auto-apply tool:** it never clicks or triggers Submit, never ticks legal declarations, never answers voluntary demographic questions, never guesses visa or salary, and never inserts AI text without your click. You review and submit every application yourself.

**Build and load (development)**

```bash
npm run ext:build        # → extension/dist (unpacked extension)
npm run ext:typecheck
npm run ext:lint
npm run ext:package      # optional: extension/ym-application-assistant.zip
```

1. Run the Career Workspace (`npm run dev`, http://localhost:5173 — the extension's bridge and AI calls expect this address; change it in the panel's Settings if you use another, and add the host to `manifest.json`).
2. Chrome → `chrome://extensions` → turn on **Developer mode** → **Load unpacked** → choose `extension/dist`. Reload the Career Workspace tab.
3. Career Workspace → Settings → **Application Assistant & Career Profile**: fill and save (= confirm) your Application Profile, then **Sync to Extension**.
4. Open a job application page and click the extension's toolbar icon to open the side panel. (Chrome only opens side panels from a click; the icon shows a dot when a form is detected.)

Branded Chrome 137+ cannot load unpacked extensions from the command line, but *Load unpacked* in `chrome://extensions` works. Edge (Chromium) should work the same way but was not tested; Firefox and Safari are not supported.

**How data reaches the extension.** The extension cannot read this app's storage, and job sites cannot either. A bridge content script runs **only on the Career Workspace's own origin** and exchanges `window.postMessage` messages with the app. *Sync to Extension* sends a sanitized **Autofill Profile** (`src/shared/autofill.ts`): the confirmed Application Profile (name, contact, links, education, experience dates, skills), the Answer Library (market-specific values kept separate), résumé references, applications (for matching; JD only for unsent ones), confirmed Career Facts and story summaries. Since Sprint 6B it also sends the minimum the Interview Companion needs about upcoming and recent interviews (id, company, role, round, date/time, meeting link, status, whether a transcript exists, number of recordings). Never synced: profile notes, imported documents, interview transcripts, audio, reviews, fact proposals, search feedback, application notes and messages. Settings shows Not synced / Synced / **Outdated** (the profile's content hash changed since the last sync).

Actions you take in the panel are queued in the extension and applied by the app the next time it is open: *Mark as Applied*, *Create Application from Page*, *Save to Application Materials* (job-specific, never the universal Answer Library), and **suggested updates** when you correct a factual value on a form (e.g. a phone number) — those wait under *Suggested updates* until you apply them. Formatting or wording changes are not learned.

**On the page.** Platform adapters for **Greenhouse, Lever, Ashby and Workday** (multi-step; rescanned automatically when the step changes) and a **Generic Form Mode** for other career sites (lower confidence; you grant access per site — *Allow Application Assistant on this site*). Fields are read from labels, ids, names, placeholders, aria attributes and option lists. Each field shows a confidence and its source:

- **Confirmed** — from your confirmed Application Profile; *Fill Confirmed* inserts only these, only into empty fields.
- **Review** — a reasonable suggestion (current role, location, notice period, years of experience, skills, unclear date formats); insert after checking.
- **Needs Input** — nothing confirmed to offer (e.g. visa sponsorship or salary without a saved answer; domain-specific "years of Python").
- **Manual Confirmation Required** — legal declarations and work-authorization attestations.
- **Manual / Optional** — voluntary self-identification; never answered for you.
- **Open-ended** — *Draft with AI* (one batched request with the question, this job and only relevant confirmed facts/stories) → Insert / Edit / Regenerate / Dismiss; never auto-inserted.

Every field supports Insert / Edit / Skip / Show; a value you change becomes **Edited by You** and is never overwritten (until *Reset Suggestion*). Password, payment and one-time-code fields are never read. Résumé uploads: the panel recommends the résumé chosen in Application Studio (else one in the application's language) and opens it in the Career Workspace (`#resume/<id>`) to download — browsers do not let extensions choose files, so you pick the file yourself. *Review Application* and the readiness checklist are informational only.

**AI modes** — Claude connected (the AI server's key stays in the Career Workspace), Demo (no key: confirmed autofill plus your saved notes, no drafting), Unavailable (Career Workspace not running: confirmed autofill still works).

**Testing.** `extension/harness/` holds mock Greenhouse / Lever / Ashby / Workday / generic / no-job pages that run the same core code beside the real side panel (`http://localhost:5173/extension/harness/index.html?page=greenhouse`, `&ai=offline|mock`), and `bridge.html`, which runs the real bridge inside the app. These are test fixtures, not real ATS pages.

**Limitations** — custom dropdowns (e.g. Workday) are shown but chosen by you; ATS markup changes over time, so adapters may need updates; iframe-embedded forms work where the frame's host is permitted; Answer Library entries are single-language (shown for review, never translated, when the form's language differs); data is per browser profile.

## Interview Companion — recording (Sprint 6B)

A **capture tool, not a live copilot.** It records only after you press **Start Recording** (every time, including on a matching meeting page), shows only the interview name, a recording indicator, the timer, Pause and Stop while it runs, and turns the recording into a transcript for the existing Transcript → Review → Question Bank → Learnings flow afterwards. There are no live suggestions, no live transcript and no AI during the interview.

**Where** — Interview Workspace → **Transcript** → *Recording* card (Start Recording · Upload Recording · Paste Transcript), with a recording bar at the bottom of every page while it runs; **Practice** → *Record Answer*; and the extension's **Interview Companion** side panel.

**Capture modes**

| Mode | Status |
| --- | --- |
| **Microphone only** | Implemented. Records your microphone (echo cancellation, noise suppression, auto gain; Opus/WebM at 64 kbps, about 0.5 MB per minute). |
| **Uploaded recording** | Implemented. MP3, M4A, WAV, WebM, MP4, up to the device limit (500 MB by default). |
| Tab audio / Tab + microphone | **Not implemented.** Nothing in the UI offers it. |

**What "Microphone only" means.** Only what your microphone hears is recorded. The interviewer is included only if your microphone picks them up (for example from laptop speakers); with headphones it is usually just you. Recordings, transcripts and reviews are labelled *Capture source: Microphone only*, speakers start as *Unknown*, and the review notes that interviewer questions may be missing. Zoom and Teams **desktop apps** are not captured in any way, and the extension does not capture tab audio on Meet, Zoom web or Teams web.

**Recording in the app** runs in that tab. Audio is written to IndexedDB in 5-second chunks, so a closed or reloaded tab loses at most the last few seconds; the next time the app opens it shows **Incomplete Recording Found** → Recover / Delete. Pause / Resume is supported. A disconnected microphone, revoked permission, full storage or recorder error stops the recording and keeps what was captured. The browser asks for the microphone only when you press Start; a one-time disclosure ("Recording can involve other people…") comes first.

**Recording in the extension** runs in an offscreen document (`chrome.offscreen`, reason `USER_MEDIA`), so it **keeps recording when the side panel is closed**; reopening the panel shows the live view again, and the toolbar icon shows **REC** (or **II** when paused) on every tab. The offscreen recorder cannot show Chrome's microphone prompt, so the side panel asks first (only when you press Start); if Chrome will not show the prompt there, a small extension tab asks once. If the browser or extension restarts mid-recording, the panel says the recording stopped and offers Recover / Delete for the saved chunks.

**Interview linking** — a recording always belongs to an interview chosen before you start (company, role and round are shown). In the extension, meeting pages are recognised from the tab URL only: Google Meet codes, Zoom meeting numbers (`/j/<id>`, `/wc/<id>`) and Teams `meetup-join` links. One matching upcoming interview is suggested (*Upcoming Interview Found → Use This Interview*); several matches are listed and none is chosen for you; no match means you choose or **Create Interview** (company, role, round, date). Quick-created interviews and finished recordings are queued in the extension and applied by the Career Workspace the next time it is open, through the existing bridge. The media is streamed to the app over an extension port that only accepts the app's own origin, stored in the app's IndexedDB, and deleted from the extension only after the app confirms it was stored. If the app is closed, nothing is lost: the recording stays in the extension (*Saved locally · will be added to the interview next time the Career Workspace is open*) and can be downloaded.

**Side panel modes** — one extension, two tools. Auto mode shows the Application Assistant on job platforms or pages with a detected form, the Interview Companion on meeting pages or while recording, and a neutral home elsewhere; the switch at the top changes it (hidden while recording).

**Transcription architecture**

```
browser (app)  ──audio──▶  Career Workspace local server  ──audio──▶  transcription provider
               /api/transcription/transcribe                (adapter: OpenAI-compatible)
transcript ──▶ existing Interview Transcript ──(only when you press a Review/Extract button)──▶ Claude
```

The browser never talks to the provider and never holds its key. `src/lib/transcription.ts` defines `TranscriptionProvider { id, status, isConfigured, getCapabilities, transcribe }` and `transcribeInterview({ recording, blob, languageHint, speakerDiarization })`, which returns `{ rawText, language, duration, segments, speakers, timestamps, providerMetadata }`. `server/transcription.ts` holds the provider adapters; the only one shipped is **OpenAI-compatible `/audio/transcriptions`** (OpenAI, or any server that copies that API, such as a local Whisper server). Audio is never sent to Claude.

**Configure transcription** — in `.env.local`, then restart `npm run dev`:

```bash
TRANSCRIPTION_PROVIDER=openai-compatible        # or "openai"
TRANSCRIPTION_API_KEY=sk-...                    # not needed for a localhost server
TRANSCRIPTION_BASE_URL=https://api.openai.com/v1
TRANSCRIPTION_MODEL=whisper-1                   # timestamps; gpt-4o-transcribe-diarize = speaker separation
TRANSCRIPTION_MAX_MB=25                         # the provider's upload limit (OpenAI: 25)
```

Settings → **Interview Companion** shows Connected / Not Configured, the provider and model, its retention note, microphone permission, storage used and free, *Keep recording after transcription*, the default language (Auto / English / Chinese / Mixed — English and Chinese are sent as a hint, Auto and Mixed let the provider detect) and *Speaker separation* when the model supports it. Files larger than `TRANSCRIPTION_MAX_MB` stay on the device and show *File too large for current transcription provider* (compressing or splitting is not implemented).

**Without a provider** (also in demo mode) recording, upload, download, playback and manual transcripts all work; after Stop the card says *Recording saved locally. Transcription is not configured.* with Download, Upload Transcript, Paste Transcript and Delete. No transcript is ever invented from audio.

**After transcription** — status goes Queued → Uploading (with progress) → Processing → Completed / Failed. The provider's text and segments are stored unchanged (`rawText`, `providerSegments`) next to the editable segments; an interview has one transcript, and replacing it with a new recording's transcription asks first. *Transcript ready* offers Open Transcript, Review Speakers and Start Interview Review (the existing review, question extraction and learnings). Diarized output is labelled *Speaker 1, Speaker 2…*; map each label once to Interviewer / You in the existing speaker editor. A failed transcription keeps the recording and offers **Retry**. Text is never translated.

**Retention and deletion** — *Keep recording after transcription* is **off** by default: after a successful transcription the audio is kept 7 days, then deleted automatically (the transcript stays); *Keep Recording* or the setting keeps it. **Delete** asks *Delete recording only* (default, keeps the transcript and a history line) or *Delete recording + transcript*. Orphaned media, recordings of deleted interviews, expired audio and stray chunks are cleaned up when the app opens. The provider retention note shown in Settings is honest: the OpenAI-compatible endpoint does not create a stored file, so there is nothing for the app to delete there and no deletion API is called; the provider's own policy applies.

**Storage and backup** — recording metadata lives in `localStorage` (`interview-recordings`, `recording-settings`, schema v7); audio lives only in IndexedDB (`ym-media`). The JSON backup includes the metadata and transcripts but **never audio**. Recordings are stored on this device only and are not synced. The app warns before recording when the browser reports little free space (under about 90 minutes of audio) and refuses to start when there is almost none.

**Practice recording** — *Record Answer* uses the same recorder with purpose `practice`; Transcribe (or *Type it myself*) fills the answer, the recorded length becomes the attempt's duration, and practice recordings never become interview transcripts or reviews.

**Privacy and security** — audio and transcript text are never written to the console; the provider key stays in the local server; meeting sites get no content scripts (the extension reads only the tab URL); the extension still never submits forms. New permissions: `offscreen`, and host access to `https://meet.google.com/*`, `https://*.zoom.us/*`, `https://teams.microsoft.com/*` (needed only to read those tabs' URLs for matching). No `tabCapture`, no microphone permission at install.

**Testing** — tested in Chromium (Playwright) with a fake microphone device and the real unpacked extension: recording, pause/resume, stop, download, upload validation, permission denial, interruption + recovery, low-storage warning, panel close/reopen while recording, offline hand-off to the app and the Greenhouse regression. Transcription was tested through the real local server against a **mock** OpenAI-compatible provider (success, failure, diarized output); a real provider was not called. Meeting pages were **mock pages served at the real Meet/Zoom URLs** (the test environment cannot reach those sites), so behaviour on live Meet, Zoom web and Teams web pages is untested.

**Known limitations** — microphone only (no tab or system audio); no Zoom/Teams desktop support; an app recording stops if its tab is closed (recoverable up to the last chunk); in the real side panel, whether Chrome shows the microphone prompt in the panel itself or needs the one-time tab was not verifiable with automated Chrome; MP4/M4A playback depends on the browser's codecs; large files are not compressed or split; speaker detection depends on the provider; recordings do not sync between devices.

## Calendar

**Calendar** (month / week / agenda) tracks application deadlines, follow-ups, online assessments, recruiter calls, interviews, offer deadlines, networking events and career fairs. Events can link to an application, and are filtered by type and market (China / Malaysia / Both, defaulting to the header's market). The Dashboard shows an **Upcoming** strip; each application's sheet shows its next event, **Add Event** and **View in Calendar**. Events are stored in `localStorage`.

**Google Calendar** (Settings → Calendar): paste an OAuth Client ID (Google Cloud Console → enable Google Calendar API → OAuth client of type *Web application* with `http://localhost:5173` as an authorised JavaScript origin), connect, and pick a default calendar. New events can then be created/updated in Google; the access token stays in memory only. Alternatively set `VITE_GOOGLE_CLIENT_ID` in `.env.local`.

**Apple Calendar**: no native sync. Events synced to Google appear in Apple Calendar when the Google account is added on iPhone/Mac; otherwise use **Download .ics** (per event) or **Export all events (.ics)** in Settings.

## Language / 语言

Switch between 中文 and English with the **中 / EN** button in the header, or under **Settings & Data → Language**. The choice is remembered, defaults to your system language, and also sets the language Claude writes analyses and search summaries in. Strings live in `src/i18n/en.ts` and `src/i18n/zh.ts`.

## Shortcuts

`N` new application · `/` search · `Esc` close · `⌘↵` save in the sheet.
