import { createContext, useContext } from 'react'
import { CodedError } from '../lib/errors'
import type { MessageKey } from './en'

export type Lang = 'en' | 'zh'
export type TFunction = (key: MessageKey, vars?: Record<string, string | number>) => string

export interface I18n {
  lang: Lang
  setLang: (lang: Lang) => void
  t: TFunction
  /** BCP 47 locale for Intl date formatting. */
  locale: string
}

export const I18nContext = createContext<I18n | null>(null)

export function useI18n(): I18n {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used inside <I18nProvider>')
  return ctx
}

/** User-facing text for a caught error. */
export function errorText(e: unknown, t: TFunction): string {
  if (e instanceof CodedError) return t(`err.${e.code}` as MessageKey)
  return e instanceof Error && e.message ? e.message : t('err.generic')
}
