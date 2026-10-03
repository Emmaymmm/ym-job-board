import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { usePersistentState } from '../hooks/usePersistentState'
import { aiStatus } from '../lib/api'
import { parseAnswers } from '../lib/answers'
import { newFact, parseCareerFacts, type CareerFactsState } from '../lib/careerFacts'
import { parsePlaybooks, parseStyleEdits, type StyleEdit } from '../lib/playbooks'
import { flagFactChange, mapUnit, parseResumeLibrary } from '../lib/resumes'
import { ANSWERS_KEY, FACTS_KEY, PLAYBOOKS_KEY, RESUMES_KEY, STYLE_EDITS_KEY } from '../lib/storage'
import { studioAgents, type AiMode } from '../lib/studioAgent'
import { CareerContext, type CareerContextValue } from './context'

export function CareerProvider({ children }: { children: ReactNode }) {
  const [factsState, setFactsState] = usePersistentState(FACTS_KEY, parseCareerFacts)
  const [library, setLibraryState] = usePersistentState(RESUMES_KEY, parseResumeLibrary)
  const [answers, setAnswersState] = usePersistentState(ANSWERS_KEY, parseAnswers)
  const [playbooks, setPlaybooksState] = usePersistentState(PLAYBOOKS_KEY, parsePlaybooks)
  const [styleEdits, setStyleEdits] = usePersistentState(STYLE_EDITS_KEY, parseStyleEdits)
  const [mode, setMode] = useState<AiMode | 'loading'>('loading')

  useEffect(() => {
    let live = true
    void aiStatus().then((ok) => live && setMode(ok === null ? 'offline' : ok ? 'claude' : 'demo'))
    return () => {
      live = false
    }
  }, [])

  const setFacts = useCallback((fn: (s: CareerFactsState) => CareerFactsState) => setFactsState(fn), [setFactsState])
  const setLibrary = useCallback((fn: Parameters<CareerContextValue['setLibrary']>[0]) => setLibraryState(fn), [setLibraryState])

  const addFacts = useCallback<CareerContextValue['addFacts']>((facts) => setFactsState((s) => ({ ...s, facts: [...s.facts, ...facts] })), [setFactsState])

  const updateFact = useCallback<CareerContextValue['updateFact']>(
    (id, patch) => {
      const before = factsState.facts.find((f) => f.id === id)
      setFactsState((s) => ({ ...s, facts: s.facts.map((f) => (f.id === id ? { ...f, ...patch, updatedAt: Date.now() } : f)) }))
      if (before && patch.text !== undefined && patch.text.trim() !== before.text.trim()) setLibraryState((l) => flagFactChange(l, id))
    },
    [factsState.facts, setFactsState, setLibraryState],
  )

  const deleteFact = useCallback<CareerContextValue['deleteFact']>(
    (id) => {
      setFactsState((s) => ({ ...s, facts: s.facts.filter((f) => f.id !== id) }))
      // Removing a fact is factual too: flag the units that cited it.
      setLibraryState((l) => flagFactChange(l, id))
    },
    [setFactsState, setLibraryState],
  )

  const propose = useCallback<CareerContextValue['propose']>(
    (p) => setFactsState((s) => (s.proposals.some((x) => x.text.trim() === p.text.trim()) ? s : { ...s, proposals: [...s.proposals, { ...p, id: crypto.randomUUID(), createdAt: Date.now() }] })),
    [setFactsState],
  )

  const confirmProposal = useCallback<CareerContextValue['confirmProposal']>(
    (id, edited) => {
      const p = factsState.proposals.find((x) => x.id === id)
      if (!p) return null
      // Provenance: Story Deep Dive proposals come from interview preparation.
      const fromStory = p.context.startsWith('story:')
      const fact = { ...newFact({ category: edited?.category ?? p.category, subject: edited?.subject ?? p.subject, text: edited?.text ?? p.text, origin: fromStory ? 'interview' : 'studio', trackHint: p.trackHint }), ...(fromStory ? { sourceRef: p.context } : {}) }
      setFactsState((s) => ({ facts: [...s.facts, fact], proposals: s.proposals.filter((x) => x.id !== id) }))
      // The bullet the user wrote now cites the fact; other résumés will see "Update Available".
      if (p.unitRef) {
        const ref = p.unitRef
        setLibraryState((l) => ({
          ...l,
          resumes: l.resumes.map((r) => (r.id === ref.resumeId ? { ...r, sections: mapUnit(r.sections, ref.unitId, (u) => ({ ...u, sourceFactIds: [...new Set([...u.sourceFactIds, fact.id])] })) } : r)),
        }))
      }
      return fact
    },
    [factsState.proposals, setFactsState, setLibraryState],
  )

  const dismissProposal = useCallback((id: string) => setFactsState((s) => ({ ...s, proposals: s.proposals.filter((x) => x.id !== id) })), [setFactsState])
  const addStyleEdit = useCallback((e: StyleEdit) => setStyleEdits((prev) => [...prev, e].slice(-50)), [setStyleEdits])

  const value = useMemo<CareerContextValue>(
    () => ({
      facts: factsState.facts,
      proposals: factsState.proposals,
      setFacts,
      addFacts,
      updateFact,
      deleteFact,
      propose,
      confirmProposal,
      dismissProposal,
      library,
      setLibrary,
      answers,
      setAnswers: (fn) => setAnswersState(fn),
      playbooks,
      setPlaybooks: (fn) => setPlaybooksState(fn),
      styleEdits,
      addStyleEdit,
      mode,
      agent: studioAgents[mode === 'claude' ? 'claude' : 'demo'],
    }),
    [factsState, setFacts, addFacts, updateFact, deleteFact, propose, confirmProposal, dismissProposal, library, setLibrary, answers, setAnswersState, playbooks, setPlaybooksState, styleEdits, addStyleEdit, mode],
  )
  return <CareerContext.Provider value={value}>{children}</CareerContext.Provider>
}
