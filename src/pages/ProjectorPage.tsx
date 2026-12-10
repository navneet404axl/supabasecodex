import { useEffect, useMemo, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, XAxis, YAxis } from 'recharts'
import { getYesProbability, useLiveMarket, type Market } from '../hooks/useLiveMarket'
import { useMarketTrades, type MarketTrade } from '../hooks/useMarketTrades'
import { useProjectorProfiles } from '../hooks/useProjectorProfiles'
import './projector.css'

type ProjectorProfiles = ReturnType<typeof useProjectorProfiles>

const chartTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' })
const percentageTicks = [0, 25, 50, 75, 100]

function Leaderboard({ leaders, error }: Pick<ProjectorProfiles, 'leaders' | 'error'>) {
  return (
    <section className="projector-leaderboard" aria-label="Leaderboard">
      <h2>Leaderboard</h2>
      {leaders.length ? (
        <ol>
          {leaders.map(({ id, nickname, coins }, index) => (
            <li key={id}>
              <span className="projector-rank" aria-hidden="true">{index + 1}</span>
              <span className="projector-truncate" title={nickname}>{nickname}</span>
              <strong aria-label={`${Math.floor(coins)} coins`}>{Math.floor(coins)}</strong>
            </li>
          ))}
        </ol>
      ) : <p className="projector-muted">{error ? 'Leaderboard unavailable' : 'Waiting for traders…'}</p>}
    </section>
  )
}

function ProjectorSidebar({ profiles, showLeaderboard = true }: {
  profiles: ProjectorProfiles
  showLeaderboard?: boolean
}) {
  const { traderCount } = profiles
  const joinUrl = `${window.location.origin}/`

  return (
    <aside className="projector-sidebar" aria-label="Join The Floor">
      <div className="projector-join">
        <h2>Scan to trade</h2>
        <a href={joinUrl} className="projector-qr" aria-label="Open the trader view">
          <QRCodeSVG value={joinUrl} size={360} bgColor="#000000" fgColor="#ffffff" marginSize={4} />
        </a>
        <p className="projector-count">
          <span className="projector-count-dot" aria-hidden="true" />
          {traderCount === null ? 'Live trader count pending' : `${traderCount} live ${traderCount === 1 ? 'trader' : 'traders'}`}
        </p>
      </div>
      {showLeaderboard && <Leaderboard leaders={profiles.leaders} error={profiles.error} />}
    </aside>
  )
}

function YesProbability({ market }: { market: Market }) {
  const probability = getYesProbability(market)
  const previous = useRef(probability)
  const number = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    const before = previous.current
    previous.current = probability
    if (before === probability || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const color = probability > before ? 'var(--color-yes)' : 'var(--color-no)'
    const animation = number.current?.animate(
      [{ color }, { color: 'var(--color-white)' }],
      { duration: 850, easing: 'ease-out' },
    )
    return () => animation?.cancel()
  }, [probability])

  return (
    <div className="projector-price">
      <p ref={number} className="projector-percent">{Math.round(probability * 100)}<span>%</span></p>
      <p className="projector-price-label">YES probability</p>
    </div>
  )
}

function PriceChart({ market, trades, error }: { market: Market; trades: MarketTrade[]; error: string | null }) {
  const data = useMemo(() => {
    const points = trades.flatMap((trade) => {
      const time = Date.parse(trade.created_at ?? '')
      return Number.isFinite(time) && trade.price_yes_after !== null
        ? [{ time, price: trade.price_yes_after * 100 }]
        : []
    })
    const created = Date.parse(market.created_at ?? '')
    const firstTrade = points[0]?.time
    const start = Number.isFinite(created) ? Math.min(created, firstTrade ?? created) : firstTrade ?? 0
    return [{ time: start, price: 50 }, ...points]
  }, [market.created_at, trades])

  const hasTrades = data.length > 1

  return (
    <section className="projector-chart" aria-label="YES probability over time">
      <h2>Price history</h2>
      {error && <p className="projector-muted">Trade history unavailable</p>}
      <div className="projector-chart-plot">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <LineChart data={data} margin={{ top: 10, right: 16, bottom: 4, left: 0 }}>
            <CartesianGrid vertical={false} stroke="#303030" strokeDasharray="5 6" />
            <XAxis
              dataKey="time" type="number" scale="time" hide={!hasTrades}
              domain={hasTrades ? ['dataMin', 'dataMax'] : [data[0].time, data[0].time + 60_000]}
              tickFormatter={(time: number) => chartTime.format(time)}
              tick={{ fill: '#a3a3a3', fontSize: 16 }} axisLine={false} tickLine={false}
              tickCount={5} minTickGap={56}
            />
            <YAxis
              type="number" domain={[0, 100]} ticks={percentageTicks} tickFormatter={(tick: number) => `${tick}%`}
              tick={{ fill: '#a3a3a3', fontSize: 16 }} axisLine={false} tickLine={false} width={62}
            />
            {!hasTrades && <ReferenceLine y={50} stroke="var(--color-yes)" strokeWidth={3} />}
            <Line type="monotoneX" dataKey="price" stroke="var(--color-yes)" strokeWidth={4} dot={false} activeDot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

function TradeTicker({ trades, nicknames, loadNicknames }: { trades: MarketTrade[] } & Pick<ProjectorProfiles, 'nicknames' | 'loadNicknames'>) {
  const recent = useMemo(() => trades.slice(-8).reverse(), [trades])

  useEffect(() => {
    const ids = new Set(recent.flatMap((trade) => trade.user_id ? [trade.user_id] : []))
    void loadNicknames([...ids])
  }, [recent, loadNicknames])

  return (
    <section className="projector-ticker" aria-label="Recent trades">
      <h2>Latest trades</h2>
      {recent.length ? (
        <ul>
          {recent.map((trade) => (
            <li key={trade.id} className={trade.side === 'yes' ? 'text-yes' : 'text-no'}>
              <strong className="projector-truncate">{nicknames.get(trade.user_id ?? '') ?? 'Trader'}</strong>
              <span>bought {trade.shares?.toFixed(0) ?? '0'} {trade.side?.toUpperCase()}</span>
            </li>
          ))}
        </ul>
      ) : <p className="projector-muted">No trades yet</p>}
    </section>
  )
}

function ProjectorMarket({ market, profiles }: { market: Market; profiles: ProjectorProfiles }) {
  const { trades, error } = useMarketTrades(market.id)

  return (
    <div className="projector-market">
      <div className="projector-market-heading">
        <h1>{market.question}</h1>
        <YesProbability market={market} />
      </div>
      <PriceChart market={market} trades={trades} error={error} />
      <TradeTicker trades={trades} nicknames={profiles.nicknames} loadNicknames={profiles.loadNicknames} />
    </div>
  )
}

function ProjectorRound({ market, profiles }: { market: Market; profiles: ProjectorProfiles }) {
  const outcome = market.status === 'resolved' ? market.outcome : null
  const [revealFinished, setRevealFinished] = useState(false)

  useEffect(() => {
    if (!outcome) return
    const timer = window.setTimeout(() => setRevealFinished(true), 5000)
    return () => window.clearTimeout(timer)
  }, [outcome])

  const showResults = Boolean(outcome && revealFinished)
  const resultColor = outcome === 'yes' ? 'text-yes' : 'text-no'

  return (
    <>
      {showResults ? (
        <section className="projector-results">
          <h1 className={resultColor}>Resolved: {outcome?.toUpperCase()}</h1>
          <Leaderboard leaders={profiles.leaders} error={profiles.error} />
        </section>
      ) : <ProjectorMarket market={market} profiles={profiles} />}
      <ProjectorSidebar profiles={profiles} showLeaderboard={!showResults} />
      {outcome && !revealFinished && (
        <div className={`projector-reveal ${resultColor}`} role="status">
          Resolved: {outcome.toUpperCase()}
        </div>
      )}
    </>
  )
}

export default function ProjectorPage() {
  const { market, error } = useLiveMarket()
  const profiles = useProjectorProfiles()

  return (
    <main className="projector-screen">
      {market ? <ProjectorRound key={market.id} market={market} profiles={profiles} /> : (
        <>
          <section className="projector-waiting">
            <h1>The Floor</h1>
            <p>{error ? 'Live market unavailable' : 'Next market coming up…'}</p>
          </section>
          <ProjectorSidebar profiles={profiles} />
        </>
      )}
    </main>
  )
}
