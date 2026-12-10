import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'

export type Side = 'yes' | 'no'

export type Market = {
  id: string
  question: string
  b: number
  q_yes: number
  q_no: number
  status: 'open' | 'closed' | 'resolved'
  outcome: Side | null
  created_at: string | null
}

export function getYesProbability({ q_yes, q_no, b }: Market) {
  return 1 / (1 + Math.exp((q_no - q_yes) / b))
}

export function useLiveMarket() {
  const channelId = useId()
  const latestRead = useRef(0)
  const [result, setResult] = useState<{ market: Market | null; error: string | null } | null>(null)

  const refresh = useCallback(async () => {
    if (!supabase) return

    const read = ++latestRead.current
    const { data, error } = await supabase
      .from('markets')
      .select('id, question, b, q_yes, q_no, status, outcome, created_at')
      .eq('is_live', true)
      .maybeSingle<Market>()

    if (read === latestRead.current) {
      setResult({ market: data, error: error?.message ?? null })
    }
  }, [])

  useEffect(() => {
    const client = supabase
    if (!client) return

    let active = true
    function onMarketChange() {
      if (active) void refresh()
    }

    // Listen to the whole table so switching is_live off also triggers a read.
    const channel = client
      .channel(`live-market:${channelId}:${latestRead.current}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'markets' }, onMarketChange)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') onMarketChange()
      })
    onMarketChange()

    return () => {
      active = false
      latestRead.current++
      void client.removeChannel(channel)
    }
  }, [channelId, refresh])

  return {
    market: result?.market ?? null,
    isLoading: result === null,
    error: result?.error ?? null,
    refresh,
  }
}
