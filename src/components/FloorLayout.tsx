import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { Profile } from '../lib/supabase'

export function FloorLayout({ children, profile, topAligned }: {
  children: ReactNode
  profile?: Profile
  topAligned?: boolean
}) {
  const mainSpacing = profile ? 'py-3 sm:py-6' : topAligned ? 'py-6 sm:py-8' : 'justify-center py-12'

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-4 sm:px-10">
      <header className="floor-header flex h-14 shrink-0 items-center justify-between gap-3 sm:h-16">
        <Link to="/" className="shrink-0 text-xl font-black tracking-tight uppercase">
          The Floor
        </Link>
        {profile && (
          <div className="flex min-w-0 items-baseline gap-2 text-sm font-bold">
            <span className="truncate" title={profile.nickname}>{profile.nickname}</span>
            <span className="shrink-0 font-mono text-yes tabular-nums" aria-live="polite">
              {profile.coins.toFixed(0)} coins
            </span>
          </div>
        )}
      </header>
      <main className={`flex flex-1 flex-col ${mainSpacing}`}>
        {children}
      </main>
    </div>
  )
}
