import { useCallback, useEffect, useMemo, type ReactNode } from 'react'
import { usePersistentState } from '../hooks/usePersistentState'
import { I18nContext, type Lang, type TFunction } from './context'
import { en } from './en'
import { zh } from './zh'

export const LANG_KEY = 'ym-job-board:lang'

const dictionaries = { en, zh }

/** Stored choice, else the browser's language. */
function parseLang(raw: unknown): Lang {
  if (raw === 'en' || raw === 'zh') return raw
  return typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = usePersistentState(LANG_KEY, parseLang)
  const locale = lang === 'zh' ? 'zh-CN' : 'en-US'

  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  const t = useCallback<TFunction>(
    (key, vars) => {
      let text: string = dictionaries[lang][key] ?? en[key]
      if (vars) for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{${k}}`, String(v))
      return text
    },
    [lang],
  )

  const value = useMemo(() => ({ lang, setLang, t, locale }), [lang, setLang, t, locale])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}
