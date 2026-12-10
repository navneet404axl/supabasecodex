import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { supabase, type Profile } from '../lib/supabase'

type ProfileResult = {
  userId: string
  profile: Profile | null
  error: string | null
}

export function useProfile(userId: string) {
  const channelId = useId()
  const latestRead = useRef(0)
  const [result, setResult] = useState<ProfileResult | null>(null)

  const refresh = useCallback(async () => {
    if (!supabase) return

    const read = ++latestRead.current
    const { data, error } = await supabase
      .from('profiles')
      .select('id, nickname, coins')
      .eq('id', userId)
      .maybeSingle()

    if (read === latestRead.current) {
      setResult((previous) => ({
        userId,
        profile: error && previous?.userId === userId ? previous.profile : data,
        error: error?.message ?? null,
      }))
    }
  }, [userId])

  useEffect(() => {
    const client = supabase
    if (!client) return

    let active = true
    function onProfileChange() {
      if (active) void refresh()
    }

    const filter = { schema: 'public', table: 'profiles', filter: `id=eq.${userId}` }
    const channel = client
      .channel(`profile:${userId}:${channelId}:${latestRead.current}`)
      .on('postgres_changes', { ...filter, event: 'INSERT' }, onProfileChange)
      .on('postgres_changes', { ...filter, event: 'UPDATE' }, onProfileChange)
      .subscribe((status) => {
        // Read again after joining or reconnecting to catch any missed changes.
        if (status === 'SUBSCRIBED') onProfileChange()
      })

    onProfileChange()

    return () => {
      active = false
      latestRead.current++
      void client.removeChannel(channel)
    }
  }, [channelId, refresh, userId])

  const current = result?.userId === userId ? result : null
  return {
    profile: current?.profile ?? null,
    isLoading: current === null,
    error: current?.error ?? null,
    refresh,
  }
}
