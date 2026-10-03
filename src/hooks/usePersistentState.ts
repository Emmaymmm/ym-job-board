import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { readKey, writeKey } from '../lib/storage'

/**
 * useState backed by a localStorage key. `parse` validates whatever is stored
 * (it receives `undefined` when nothing is). Synced across tabs.
 */
export function usePersistentState<T>(key: string, parse: (raw: unknown) => T): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => parse(readKey(key)))

  useEffect(() => writeKey(key, value), [key, value])

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) setValue(parse(readKey(key)))
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [key, parse])

  return [value, setValue]
}
