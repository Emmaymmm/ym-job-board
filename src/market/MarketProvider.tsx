import { useCallback, useMemo, type ReactNode } from 'react'
import { usePersistentState } from '../hooks/usePersistentState'
import { parseMarketSettings, type Market, type MarketSettings } from '../lib/markets'
import { MARKET_KEY } from '../lib/storage'
import { MarketContext } from './context'

export function MarketProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = usePersistentState(MARKET_KEY, parseMarketSettings)
  const update = useCallback((fn: (prev: MarketSettings) => MarketSettings) => setSettings(fn), [setSettings])
  const market = settings.activeMarket
  const setMarket = useCallback((activeMarket: Market) => setSettings((s) => ({ ...s, activeMarket })), [setSettings])
  const value = useMemo(() => ({ settings, update, market, setMarket }), [settings, update, market, setMarket])
  return <MarketContext.Provider value={value}>{children}</MarketContext.Provider>
}
