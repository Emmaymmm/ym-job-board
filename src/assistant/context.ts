import { createContext, useContext } from 'react'
import type { useApplicationAssistant } from './useApplicationAssistant'

export type AssistantApi = ReturnType<typeof useApplicationAssistant>

export const AssistantContext = createContext<AssistantApi | null>(null)

export function useAssistant(): AssistantApi {
  const ctx = useContext(AssistantContext)
  if (!ctx) throw new Error('useAssistant must be used inside <AssistantContext.Provider>')
  return ctx
}
