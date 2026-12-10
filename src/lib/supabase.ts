import { createClient } from '@supabase/supabase-js'

export type Profile = {
  id: string
  nickname: string
  coins: number
}

type Database = {
  public: {
    Tables: {
      profiles: {
        Row: Profile
        Insert: Profile
        Update: Partial<Profile>
        Relationships: []
      }
    }
    Views: Record<never, never>
    Functions: {
      set_nickname: {
        Args: { p_nickname: string }
        Returns: unknown
      }
    }
  }
}

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

export const supabase = url && anonKey ? createClient<Database>(url, anonKey) : null
