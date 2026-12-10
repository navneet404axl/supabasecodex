import { useEffect, useId, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Side } from './useLiveMarket'

export type MarketTrade = {
  id: number
  user_id: string | null
  side: Side | null
  shares: number | null
  price_yes_after: number | null
  created_at: string | null
}

function mergeTrades(current: MarketTrade[], incoming: MarketTrade[]) {
  if (!incoming.length) return current
  const byId = new Map(current.map((trade) => [trade.id, trade]))
  for (const trade of incoming) byId.set(trade.id, trade)
  return Array.from(byId.values()).sort((a, b) =>
    Date.parse(a.created_at ?? '') - Date.parse(b.created_at ?? '') || a.id - b.id,
  )
}

export function useMarketTrades(marketId: string) {
  const channelId = useId()
  const subscription = useRef(0)
  const [result, setResult] = useState<{
    marketId: string
    trades: MarketTrade[]
    error: string | null
  } | null>(null)

  useEffect(() => {
    const client = supabase
    if (!client) return

    const controller = new AbortController()
    let readVersion = 0

    function append(trades: MarketTrade[], error: string | null = null) {
      setResult((current) => ({
        marketId,
        trades: mergeTrades(current?.marketId === marketId ? current.trades : [], trades),
        error,
      }))
    }

    async function loadHistory() {
      if (!client || controller.signal.aborted) return
      const version = ++readVersion
      const trades: MarketTrade[] = []
      const pageSize = 500

      for (let offset = 0; !controller.signal.aborted; offset += pageSize) {
        const { data, error } = await client
          .from('trades')
          .select('id, user_id, side, shares, price_yes_after, created_at')
          .eq('market_id', marketId)
          .order('created_at')
          .order('id')
          .range(offset, offset + pageSize - 1)
          .abortSignal(controller.signal)
          .overrideTypes<MarketTrade[], { merge: false }>()

        if (controller.signal.aborted || version !== readVersion) return
        if (error) {
          append(trades, error.message)
          return
        }
        trades.push(...data)
        if (data.length < pageSize) {
          append(trades)
          return
        }
      }
    }

    const channel = client
      .channel(`market-trades:${marketId}:${channelId}:${++subscription.current}`)
      .on<MarketTrade>('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'trades', filter: `market_id=eq.${marketId}`,
      }, ({ new: trade }) => {
        if (!controller.signal.aborted) append([trade])
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') void loadHistory()
      })

    void loadHistory()

    return () => {
      controller.abort()
      void client.removeChannel(channel)
    }
  }, [channelId, marketId])

  return result?.marketId === marketId ? result : { trades: [], error: null }
}
