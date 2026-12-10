import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { supabase, type Profile } from '../lib/supabase'

type TraderName = Pick<Profile, 'id' | 'nickname'>

export function useProjectorProfiles() {
  const channelId = useId()
  const subscription = useRef(0)
  const pendingNames = useRef(new Set<string>())
  const [nicknames, setNicknames] = useState(new Map<string, string>())
  const [leaders, setLeaders] = useState<Profile[]>([])
  const [traderCount, setTraderCount] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const remember = useCallback((rows: TraderName[]) => {
    setNicknames((current) => {
      if (rows.every(({ id, nickname }) => current.get(id) === nickname)) return current
      const updated = new Map(current)
      for (const { id, nickname } of rows) updated.set(id, nickname)
      return updated
    })
  }, [])

  const loadNicknames = useCallback(async (userIds: string[]) => {
    if (!supabase) return
    const missing = userIds.filter((id) => !nicknames.has(id) && !pendingNames.current.has(id))
    if (!missing.length) return
    for (const id of missing) pendingNames.current.add(id)

    try {
      const { data } = await supabase.from('profiles').select('id, nickname').in('id', missing)
      if (data) remember(data)
    } finally {
      for (const id of missing) pendingNames.current.delete(id)
    }
  }, [nicknames, remember])

  useEffect(() => {
    const client = supabase
    if (!client) return

    const controller = new AbortController()
    let timer: number | undefined
    let lastRead = -Infinity
    let reading = false
    let queued = false

    function scheduleRead() {
      if (controller.signal.aborted || timer !== undefined) return
      if (reading) {
        queued = true
        return
      }
      const delay = 1000 - (performance.now() - lastRead)
      if (delay > 0) {
        timer = window.setTimeout(() => {
          timer = undefined
          scheduleRead()
        }, delay)
        return
      }
      void readLeaderboard()
    }

    async function readLeaderboard() {
      if (!client) return
      reading = true
      lastRead = performance.now()

      try {
        const { data, count, error } = await client
          .from('profiles')
          .select('id, nickname, coins', { count: 'exact' })
          .order('coins', { ascending: false })
          .order('id')
          .limit(10)
          .abortSignal(controller.signal)

        if (controller.signal.aborted) return
        setError(error?.message ?? null)
        if (data) {
          setLeaders(data)
          setTraderCount(count)
          remember(data)
        }
      } finally {
        reading = false
        if (queued) {
          queued = false
          scheduleRead()
        }
      }
    }

    const channel = client
      .channel(`projector-profiles:${channelId}:${++subscription.current}`)
      .on<Profile>('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, (change) => {
        if (controller.signal.aborted) return
        if (change.eventType !== 'DELETE') remember([change.new])
        scheduleRead()
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') scheduleRead()
      })

    scheduleRead()

    return () => {
      controller.abort()
      window.clearTimeout(timer)
      void client.removeChannel(channel)
    }
  }, [channelId, remember])

  return { leaders, traderCount, error, nicknames, loadNicknames }
}
