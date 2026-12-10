import { createClient } from '@supabase/supabase-js'

export type Profile = {
  id: string
  nickname: string
  coins: number
}

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

export const supabase = url && anonKey ? createClient(url, anonKey) : null
