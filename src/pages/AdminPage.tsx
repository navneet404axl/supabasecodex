import { useRef, useState, type FormEvent } from 'react'
import { FloorLayout } from '../components/FloorLayout'
import { useAdminMarkets, type AdminMarket } from '../hooks/useAdminMarkets'
import { getYesProbability, type Side } from '../hooks/useLiveMarket'
import { supabase } from '../lib/supabase'

const adminKeyStorage = 'floor_admin_key'

const presets = [
  'Will this demo crash in the next 60 seconds?',
  'Will The Floor win NYC Builder Day?',
  'Will more than 30 people trade in the next 2 minutes?',
  "Will the next demo use the word 'agent'?",
]

type HostAction =
  | { name: 'create_market'; args: { p_question: string } }
  | { name: 'set_live' | 'close_market'; args: { p_market_id: string } }
  | { name: 'resolve_market'; args: { p_market_id: string; p_outcome: Side } }

const statusStyles = {
  open: 'border-yes/30 bg-yes/10 text-yes',
  closed: 'border-amber-400/30 bg-amber-400/10 text-amber-300',
  resolved: 'border-white/20 bg-white/10 text-neutral-200',
}

function AdminKeyForm({ onSave }: { onSave: (key: string) => void }) {
  const [draft, setDraft] = useState('')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (draft.trim()) onSave(draft.trim())
  }

  return (
    <form onSubmit={submit} className="w-full max-w-md">
      <h1 className="display-heading">Host controls</h1>
      <label className="mt-7 block text-sm font-bold" htmlFor="admin-key">Admin key</label>
      <input
        autoComplete="current-password"
        className="admin-field mt-2"
        id="admin-key"
        onChange={(event) => setDraft(event.target.value)}
        required
        type="password"
        value={draft}
      />
      <button className="floor-button mt-3" disabled={!draft.trim()} type="submit">Continue</button>
    </form>
  )
}

function MarketCard({ market, busy, onAction }: { market: AdminMarket; busy: boolean; onAction: (action: HostAction) => void }) {
  const marketArgs = { p_market_id: market.id }
  const yesPercent = Math.round(getYesProbability(market) * 100)
  const tradeCount = market.trades[0]?.count ?? 0
  const resolved = market.status === 'resolved'

  function resolve(side: Side) {
    if (window.confirm(`Resolve this market as ${side.toUpperCase()} and pay out winning shares?\n\n${market.question}`)) {
      onAction({ name: 'resolve_market', args: { ...marketArgs, p_outcome: side } })
    }
  }

  return (
    <li className="rounded-xl border border-white/15 bg-white/4 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="wrap-anywhere text-xl leading-tight font-black sm:text-2xl">{market.question}</h3>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <span className={`admin-badge ${statusStyles[market.status]}`}>
              {resolved && market.outcome ? `Resolved ${market.outcome.toUpperCase()}` : market.status}
            </span>
            {market.is_live && <span className="admin-badge border-yes bg-yes text-floor">Live</span>}
            <span className="font-mono text-sm text-neutral-300 tabular-nums">{tradeCount} {tradeCount === 1 ? 'trade' : 'trades'}</span>
          </div>
        </div>
        <span className="shrink-0 font-mono text-lg leading-tight font-black text-yes tabular-nums sm:text-2xl">
          {yesPercent}%<span className="ml-1 text-xs sm:text-sm">YES</span>
        </span>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <button
          className="admin-action border-white/30 bg-white/10"
          type="button"
          disabled={busy || market.is_live || resolved}
          onClick={() => onAction({ name: 'set_live', args: marketArgs })}
        >
          Go live
        </button>
        <button
          className="admin-action border-white/30 bg-white/10"
          type="button"
          disabled={busy || market.status !== 'open'}
          onClick={() => onAction({ name: 'close_market', args: marketArgs })}
        >
          Close
        </button>
        <button className="admin-action border-yes/40 bg-yes/10 text-yes" type="button" disabled={busy || resolved} onClick={() => resolve('yes')}>
          Resolve YES
        </button>
        <button className="admin-action border-no/40 bg-no/10 text-no" type="button" disabled={busy || resolved} onClick={() => resolve('no')}>
          Resolve NO
        </button>
      </div>
    </li>
  )
}

function HostControls({ adminKey, onChangeKey }: { adminKey: string; onChangeKey: () => void }) {
  const { markets, error: loadError, refresh } = useAdminMarkets()
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const pending = useRef(false)

  async function runAction(action: HostAction, afterSuccess?: () => void) {
    if (!supabase || pending.current) return
    pending.current = true
    setBusy(true)
    setActionError(null)

    try {
      const { error } = await supabase.rpc(action.name, { p_key: adminKey, ...action.args })
      if (error) {
        setActionError(error.message)
      } else {
        afterSuccess?.()
        void refresh()
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Market action failed.')
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  function createMarket(text: string, afterSuccess?: () => void) {
    return runAction({ name: 'create_market', args: { p_question: text } }, afterSuccess)
  }

  function submitMarket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (question.trim()) void createMarket(question.trim(), () => setQuestion(''))
  }

  return (
    <div className="flex flex-col gap-6 sm:gap-7">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-4xl font-black tracking-tight sm:text-5xl">Host controls</h1>
        <button className="text-sm font-bold text-neutral-300 underline underline-offset-4 hover:text-white disabled:opacity-50" type="button" onClick={onChangeKey} disabled={busy}>
          Change key
        </button>
      </div>

      {(actionError || loadError) && (
        <div className="sticky top-2 z-10 rounded-lg border border-no/60 bg-[#351414] px-4 py-3 font-bold text-red-200" role="alert">
          {actionError || `Could not load markets. ${loadError}`}
          {!actionError && (
            <button className="ml-3 underline" type="button" onClick={() => void refresh()}>Retry</button>
          )}
        </div>
      )}

      <section className="rounded-xl border border-white/15 bg-white/4 p-4 sm:p-5" aria-label="Create a market">
        <form onSubmit={submitMarket}>
          <label className="block text-xl font-black" htmlFor="new-market">New market</label>
          <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
            <input
              className="admin-field"
              disabled={busy}
              id="new-market"
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="Enter a YES or NO question"
              required
              value={question}
            />
            <button className="floor-button min-w-28" disabled={busy || !question.trim()} type="submit">Create</button>
          </div>
        </form>
        <div className="mt-5">
          <h2 className="text-sm font-bold text-neutral-300">Create from a preset</h2>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {presets.map((preset) => (
              <button
                className="admin-action border-white/20 bg-white/5 text-left"
                disabled={busy}
                key={preset}
                onClick={() => void createMarket(preset)}
                type="button"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section aria-labelledby="markets-title">
        <h2 id="markets-title" className="text-2xl font-black tracking-tight sm:text-3xl">Markets</h2>
        {markets ? (
          markets.length ? (
            <ul className="mt-3 grid gap-3">
              {markets.map((market) => <MarketCard key={market.id} market={market} busy={busy} onAction={(action) => void runAction(action)} />)}
            </ul>
          ) : <p className="mt-3 text-neutral-300">No markets yet.</p>
        ) : !loadError && <p className="mt-3 text-neutral-300" role="status">Loading markets…</p>}
      </section>
    </div>
  )
}

export default function AdminPage() {
  const [adminKey, setAdminKey] = useState(() => localStorage.getItem(adminKeyStorage) ?? '')

  function saveKey(key: string) {
    localStorage.setItem(adminKeyStorage, key)
    setAdminKey(key)
  }

  function changeKey() {
    localStorage.removeItem(adminKeyStorage)
    setAdminKey('')
  }

  if (!supabase) {
    return <FloorLayout><p role="alert">Connect Supabase to use the host controls.</p></FloorLayout>
  }

  return (
    <FloorLayout topAligned={Boolean(adminKey)}>
      {adminKey ? <HostControls adminKey={adminKey} onChangeKey={changeKey} /> : <AdminKeyForm onSave={saveKey} />}
    </FloorLayout>
  )
}
