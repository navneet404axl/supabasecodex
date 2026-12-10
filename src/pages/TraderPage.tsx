import { useEffect, useState, type FormEvent } from 'react'
import { FloorLayout } from '../components/FloorLayout'
import { useProfile } from '../hooks/useProfile'
import { supabase } from '../lib/supabase'
import { TraderMarket } from './TraderMarket'

const maxNicknameLength = 20

let pendingSignIn: Promise<string> | undefined

function getTraderId() {
  const client = supabase
  if (!client) return Promise.reject(new Error('Supabase configuration is missing.'))

  // A remount can reuse the sign-in already in progress.
  pendingSignIn ??= (async () => {
    const { data, error } = await client.auth.getSession()
    if (error) throw error
    if (data.session) return data.session.user.id

    const signIn = await client.auth.signInAnonymously()
    if (signIn.error) throw signIn.error
    if (!signIn.data.session) throw new Error('Could not start a trader session.')
    return signIn.data.session.user.id
  })().finally(() => {
    pendingSignIn = undefined
  })

  return pendingSignIn
}

function NicknameForm({ onSaved }: { onSaved: () => Promise<void> }) {
  const [nickname, setNickname] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = nickname.trim()
    if (!supabase || !value || value.length > maxNicknameLength || isSaving) return

    setError(null)
    setIsSaving(true)
    try {
      const { error } = await supabase.rpc('set_nickname', { p_nickname: value })
      if (error) throw error
      await onSaved()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save your nickname.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <form className="w-full max-w-xl" onSubmit={submit}>
      <h1 className="display-heading" id="nickname-heading">Pick a nickname</h1>
      <div className="relative mt-8">
        <input
          aria-labelledby="nickname-heading"
          aria-describedby={error ? 'nickname-error' : undefined}
          autoComplete="nickname"
          className="w-full rounded-lg border border-white/20 bg-white/5 px-4 py-4 pr-20 text-base font-bold text-white placeholder:text-neutral-500 focus:border-yes focus:outline-none"
          disabled={isSaving}
          maxLength={maxNicknameLength}
          onChange={(event) => setNickname(event.target.value)}
          placeholder="Your nickname"
          required
          value={nickname}
        />
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-4 flex items-center font-mono text-xs tabular-nums text-neutral-400">
          {nickname.length}/{maxNicknameLength}
        </span>
      </div>
      {error && <p id="nickname-error" role="alert" className="mt-3 text-sm text-no">{error}</p>}
      <button className="floor-button mt-4 w-full" disabled={!nickname.trim() || isSaving} type="submit">
        {isSaving ? 'Joining…' : 'Join the floor'}
      </button>
    </form>
  )
}

function Retry({ title, message, onRetry }: { title: string; message: string; onRetry: () => void }) {
  return (
    <div className="max-w-xl">
      <h1 className="display-heading">{title}</h1>
      <p className="mt-4 text-neutral-300" role="alert">{message}</p>
      <button className="floor-button mt-5" type="button" onClick={onRetry}>Try again</button>
    </div>
  )
}

function TraderProfile({ userId }: { userId: string }) {
  const { profile, isLoading, error, refresh } = useProfile(userId)

  if (profile) {
    return (
      <FloorLayout profile={profile}>
        <TraderMarket userId={userId} refreshProfile={refresh} />
      </FloorLayout>
    )
  }

  let content = <NicknameForm onSaved={refresh} />
  if (isLoading) content = <p role="status">Loading your profile…</p>
  if (error) content = <Retry title="Profile unavailable" message={error} onRetry={refresh} />

  return (
    <FloorLayout>{content}</FloorLayout>
  )
}

export function TraderPage() {
  const [userId, setUserId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!supabase) return

    let active = true
    void getTraderId().then(
      (id) => { if (active) setUserId(id) },
      (error: unknown) => {
        if (active) setError(error instanceof Error ? error.message : 'Could not connect to The Floor.')
      },
    )

    return () => { active = false }
  }, [attempt])

  if (!supabase) {
    return (
      <FloorLayout>
        <div className="max-w-xl">
          <h1 className="display-heading">Connect Supabase</h1>
          <p className="mt-4 text-neutral-300">Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local.</p>
        </div>
      </FloorLayout>
    )
  }

  if (error) {
    return (
      <FloorLayout>
        <Retry title="Could not join" message={error} onRetry={() => {
          setError(null)
          setAttempt((value) => value + 1)
        }} />
      </FloorLayout>
    )
  }

  if (!userId) return <FloorLayout><p role="status">Connecting to The Floor…</p></FloorLayout>
  return <TraderProfile key={userId} userId={userId} />
}
