# Scheduled tailoring run (one-tap apply without an API key)

When no Anthropic API key is set, "一键投递 / Apply for me" queues the application with
`autoApply.tailorBy = 'claude'` and a `request` (languages and the base résumé of each).
Cloud Sync uploads it to the data repository. A scheduled Claude session then:

1. Clones the code repository and the user's Cloud Sync data repository.
2. `node scripts/tailor-queue.mjs list <data-repo>` — prints the waiting tasks (JD, the base
   résumé's editable and protected lines per language) and the Experience Bank facts.
3. For each task and language, writes a TailorSchema answer (src/lib/schemas.ts) following
   TAILOR_SYSTEM and tailorPrompt (src/lib/studioPrompts.ts): same facts only, Singapore résumé
   conventions for English, plain wording, never rewrite protected lines, ids exactly as given.
4. Optional `sectionMoves` [{entryId, to, subheading}] move a whole entry between Projects and Experience (e.g. paid contract work for a job outside mainland China), by position id.
5. `node scripts/tailor-queue.mjs add <data-repo> answers.json`, then commits and pushes
   `data/claude-results.json` only. No other file in the data repository is written, so the
   app's own uploads never conflict with the run.
5. The app picks the answers up on its next sync, makes one tailored copy per language from the
   named base (the base is never changed) and asks the user to check and confirm.

Nothing is submitted by this run.
