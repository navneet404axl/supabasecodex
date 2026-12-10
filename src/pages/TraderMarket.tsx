import { useEffect, useRef, useState } from 'react'
import { useLiveMarket, type Side } from '../hooks/useLiveMarket'
import { supabase } from '../lib/supabase'

const amounts = [25, 50, 100, 250]
const sides = ['yes', 'no'] as const

type Position = {
  yes_shares: number | null
  no_shares: number | null
}

type Toast = { message: string; kind: 'success' | 'error' }

function usePosition(userId: string, marketId: string | undefined, resolved: boolean, revision: number) {
  const [result, setResult] = useState<{
    marketId: string
    position: Position | null
    error: string | null
  } | null>(null)

  useEffect(() => {
    if (!supabase || !marketId) return

    const controller = new AbortController()
    void supabase
      .from('positions')
      .select('yes_shares, no_shares')
      .eq('user_id', userId)
      .eq('market_id', marketId)
      .abortSignal(controller.signal)
      .maybeSingle<Position>()
      .then(({ data, error }) => {
        if (!controller.signal.aborted) {
          setResult({ marketId, position: data, error: error?.message ?? null })
        }
      })

    return () => controller.abort()
  }, [userId, marketId, resolved, revision])

  return result?.marketId === marketId ? result : null
}

function MarketState({ message, waiting = false }: { message: string; waiting?: boolean }) {
  return (
    <p className="flex flex-1 items-center justify-center gap-3 text-center text-lg font-bold" role="status">
      {waiting && <span aria-hidden="true" className="size-2 rounded-full bg-yes motion-safe:animate-pulse" />}
      {message}
    </p>
  )
}

export function TraderMarket({ userId, refreshProfile }: { userId: string; refreshProfile: () => Promise<void> }) {
  const { market, isLoading, error, refresh } = useLiveMarket()
  const [amount, setAmount] = useState(50)
  const [isTrading, setIsTrading] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const [positionRevision, setPositionRevision] = useState(0)
  const pendingTrade = useRef(false)
  const position = usePosition(userId, market?.id, market?.status === 'resolved', positionRevision)

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 4500)
    return () => window.clearTimeout(timer)
  }, [toast])

  async function buy(side: Side) {
    if (!supabase || market?.status !== 'open' || pendingTrade.current) return

    pendingTrade.current = true
    setIsTrading(true)
    setToast(null)

    try {
      const { data, error } = await supabase.rpc('trade', {
        p_market_id: market.id,
        p_side: side,
        p_coins: amount,
      })

      if (error) {
        setToast({ message: error.message, kind: 'error' })
      } else {
        setToast({ message: `Bought ${Number(data.shares).toFixed(1)} ${side.toUpperCase()} shares`, kind: 'success' })
        navigator.vibrate?.(30)
      }
    } catch (error) {
      setToast({ message: error instanceof Error ? error.message : 'Could not complete the trade.', kind: 'error' })
    } finally {
      setPositionRevision((value) => value + 1)
      void refresh()
      void refreshProfile()
      pendingTrade.current = false
      setIsTrading(false)
    }
  }

  const tradeToast = toast && (
    <div
      className={`trade-toast ${toast.kind === 'error' ? 'border-no' : 'border-yes'}`}
      role={toast.kind === 'error' ? 'alert' : 'status'}
    >
      {toast.message}
    </div>
  )

  if (isLoading) return <MarketState message="Loading the market…" />
  if (error) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <p role="alert">{error}</p>
        <button type="button" className="floor-button" onClick={refresh}>Retry market</button>
        {tradeToast}
      </div>
    )
  }
  if (!market) {
    return <><MarketState message="Waiting for the next market…" waiting />{tradeToast}</>
  }

  const yesProbability = 1 / (1 + Math.exp((market.q_no - market.q_yes) / market.b))
  const yesCents = Math.round(yesProbability * 100)
  const noCents = 100 - yesCents
  const yesShares = position?.position?.yes_shares ?? 0
  const noShares = position?.position?.no_shares ?? 0
  const payout = market.outcome === 'yes' ? yesShares : noShares

  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 sm:gap-6">
      <section className="flex flex-1 flex-col justify-center gap-3" aria-labelledby="market-question">
        <h1 id="market-question" className="market-question wrap-anywhere font-black tracking-tight">
          {market.question}
        </h1>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0">
          <p className="market-probability font-black tracking-tight text-yes tabular-nums">{yesCents}%</p>
          <p className="font-mono text-sm font-bold text-yes">YES probability</p>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-no" aria-hidden="true">
          <div className="h-full bg-yes motion-safe:transition-[width]" style={{ width: `${yesProbability * 100}%` }} />
        </div>
        <div className="flex justify-between font-mono text-xs font-bold tabular-nums" aria-hidden="true">
          <span className="text-yes">YES {yesCents}¢</span>
          <span className="text-no">NO {noCents}¢</span>
        </div>
      </section>

      {market.status === 'open' && (
        <section aria-label="Trading controls" className="flex flex-col gap-3" aria-busy={isTrading}>
          <fieldset disabled={isTrading}>
            <legend className="mb-2 text-sm font-bold text-neutral-300">Spend (coins)</legend>
            <div className="grid grid-cols-4 gap-2">
              {amounts.map((coins) => (
                <button
                  aria-pressed={amount === coins}
                  className="amount-chip"
                  key={coins}
                  onClick={() => setAmount(coins)}
                  type="button"
                >
                  {coins.toFixed(0)}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-2 sm:gap-3">
            {sides.map((side) => (
              <button
                className={`trade-button ${side === 'yes' ? 'bg-yes' : 'bg-no'}`}
                disabled={isTrading}
                key={side}
                onClick={() => void buy(side)}
                type="button"
              >
                <span>Buy {side.toUpperCase()}</span>{' '}
                <span className="font-mono tabular-nums">@ {side === 'yes' ? yesCents : noCents}¢</span>
              </button>
            ))}
          </div>
          {isTrading && <p className="sr-only" role="status">Placing trade…</p>}
        </section>
      )}

      {market.status === 'closed' && (
        <p className="market-notice" role="status">Trading closed, waiting for result</p>
      )}

      {market.status === 'resolved' && market.outcome && (
        <div className="market-notice" role="status">
          <p className={`text-lg ${market.outcome === 'yes' ? 'text-yes' : 'text-no'}`}>
            Resolved {market.outcome.toUpperCase()}
          </p>
          {position && !position.error && (
            <p className="mt-1 text-sm font-medium">
              {payout > 0 ? 'You won' : yesShares || noShares ? 'You lost' : 'You held no shares'} · {payout.toFixed(0)} coins paid out
            </p>
          )}
        </div>
      )}

      <div className="min-h-6 text-sm text-neutral-300">
        {position?.error ? (
          <p role="status">
            Position unavailable.{' '}
            <button className="font-bold text-yes underline" type="button" onClick={() => setPositionRevision((value) => value + 1)}>
              Retry
            </button>
          </p>
        ) : (
          <p aria-live="polite">
            Your position: {position ? (
              <strong className="font-mono tabular-nums">
                <span className="text-yes">{yesShares.toFixed(1)} YES</span>
                <span aria-hidden="true"> · </span>
                <span className="text-no">{noShares.toFixed(1)} NO</span>
              </strong>
            ) : 'Loading…'}
          </p>
        )}
      </div>
      {tradeToast}
    </div>
  )
}
