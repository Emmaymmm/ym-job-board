import { createContext, useContext } from 'react'
import type { Market, MarketSettings } from '../lib/markets'

export interface MarketContextValue {
  settings: MarketSettings
  update: (fn: (prev: MarketSettings) => MarketSettings) => void
  /** The market the whole app is showing. */
  market: Market
  setMarket: (market: Market) => void
}

export const MarketContext = createContext<MarketContextValue | null>(null)

export function useMarket(): MarketContextValue {
  const ctx = useContext(MarketContext)
  if (!ctx) throw new Error('useMarket must be used inside <MarketProvider>')
  return ctx
}
