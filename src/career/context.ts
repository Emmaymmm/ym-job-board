import { createContext, useContext } from 'react'
import type { AnswerLibrary } from '../lib/answers'
import type { CareerFact, CareerFactsState, FactProposal } from '../lib/careerFacts'
import type { Playbooks, StyleEdit } from '../lib/playbooks'
import type { ResumeLibrary } from '../lib/resumes'
import type { AiMode, StudioAgent } from '../lib/studioAgent'

export interface CareerContextValue {
  facts: CareerFact[]
  proposals: FactProposal[]
  setFacts: (fn: (s: CareerFactsState) => CareerFactsState) => void
  /** Add a confirmed fact. Bulk extraction uses origin "profile_extract" (no résumé alerts). */
  addFacts: (facts: CareerFact[]) => void
  /** Edit a fact. A text change is a factual change: units citing it are flagged, never rewritten. */
  updateFact: (id: string, patch: Partial<Pick<CareerFact, 'text' | 'subject' | 'category'>>) => void
  deleteFact: (id: string) => void
  propose: (p: Omit<FactProposal, 'id' | 'createdAt'>) => void
  /** Confirm a proposal (optionally edited) into the Career Brain; links the originating résumé unit. */
  confirmProposal: (id: string, edited?: Partial<Pick<FactProposal, 'text' | 'subject' | 'category'>>) => CareerFact | null
  dismissProposal: (id: string) => void
  library: ResumeLibrary
  setLibrary: (fn: (l: ResumeLibrary) => ResumeLibrary) => void
  answers: AnswerLibrary
  setAnswers: (fn: (a: AnswerLibrary) => AnswerLibrary) => void
  playbooks: Playbooks
  setPlaybooks: (fn: (p: Playbooks) => Playbooks) => void
  styleEdits: StyleEdit[]
  addStyleEdit: (e: StyleEdit) => void
  /** Claude when the local server has an API key; otherwise labelled demo rules. */
  mode: AiMode | 'loading'
  agent: StudioAgent
}

export const CareerContext = createContext<CareerContextValue | null>(null)

export function useCareer(): CareerContextValue {
  const ctx = useContext(CareerContext)
  if (!ctx) throw new Error('useCareer must be used inside <CareerProvider>')
  return ctx
}
