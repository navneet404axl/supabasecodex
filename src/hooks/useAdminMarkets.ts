import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Market } from './useLiveMarket'

export type AdminMarket = Market & {
  is_live: boolean
  trades: { count: number }[]
}

export function useAdminMarkets() {
  const channelId = useId()
  const subscription = useRef(0)
  const request = useRef<AbortController | null>(null)
  const refreshQueued = useRef(false)
  const [markets, setMarkets] = useState<AdminMarket[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async function refreshMarkets() {
    if (!supabase) return
    if (request.current) {
      refreshQueued.current = true
      return
    }

    const controller = new AbortController()
    request.current = controller
    const rows: AdminMarket[] = []
    const pageSize = 250

    try {
      for (let offset = 0; !controller.signal.aborted; offset += pageSize) {
        const { data, error } = await supabase
          .from('markets')
          .select('id, question, b, q_yes, q_no, status, outcome, created_at, is_live, trades(count)')
          .order('created_at', { ascending: false, nullsFirst: false })
          .order('id', { ascending: false })
          .range(offset, offset + pageSize - 1)
          .abortSignal(controller.signal)
          .overrideTypes<AdminMarket[], { merge: false }>()

        if (controller.signal.aborted) return
        if (error) {
          setError(error.message)
          return
        }
        rows.push(...data)
        if (data.length < pageSize) {
          setMarkets(rows)
          setError(null)
          return
        }
      }
    } finally {
      if (request.current === controller) {
        request.current = null
        if (refreshQueued.current) {
          refreshQueued.current = false
          void refreshMarkets()
        }
      }
    }
  }, [])

  useEffect(() => {
    const client = supabase
    if (!client) return

    let active = true
    function onMarketChange() {
      if (active) void refresh()
    }

    const channel = client
      .channel(`admin-markets:${channelId}:${++subscription.current}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'markets' }, onMarketChange)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') onMarketChange()
      })
    onMarketChange()

    return () => {
      active = false
      request.current?.abort()
      request.current = null
      refreshQueued.current = false
      void client.removeChannel(channel)
    }
  }, [channelId, refresh])

  return { markets, error, refresh }
}
