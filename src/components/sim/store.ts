import { reactive } from 'vue'
import { Engine } from '../../lib/engine'
import { availableTickers, loadStocks, type LoadedStock } from '../../lib/dataLoader'
import { openingEventFeed } from '../../lib/events'
import { getSelectedTicker, setSelectedTicker } from '../../lib/preferences'
import type { SimulationOptions, StockEvent, Trade, TradeSide } from '../../lib/types'

export type ChartRange = 'day' | 'week' | 'month' | 'max'

export const CHART_RANGES: Array<{ key: ChartRange; label: string }> = [
    { key: 'day', label: 'Day' },
    { key: 'week', label: 'Week' },
    { key: 'month', label: 'Month' },
    { key: 'max', label: 'Max' },
]

/** A snapshot of one holding of the random-trading bot. */
export interface RandomTraderPosition {
    ticker: string
    shares: number
    avgCost: number
    price: number
}

/** A plain snapshot of the random trader's portfolio for display. */
export interface RandomTraderHoldings {
    cash: number
    positions: RandomTraderPosition[]
    tradeCount: number
}

/** A snapshot of one "just hold" fake player's portfolio, per stock. */
export interface JustHoldTraderHoldings {
    ticker: string
    cash: number
    shares: number
    avgCost: number
    price: number | null
    tradeCount: number
}

export interface SimState {
    stocks: LoadedStock[]
    engine: Engine | null
    /** Merged event feed across all stocks, newest first, capped at 50. */
    eventFeed: StockEvent[]
    /** Ticker of the stock shown in the main display. */
    selectedTicker: string
    loading: boolean
    loadError: string | null
    loadProgress: { loaded: number; total: number; ticker: string } | null
    started: boolean
    finished: boolean
    /** Monotonic counter bumped on every engine tick so views can react. */
    version: number
    /** Toast shown when a pending limit or stop-loss order fills. */
    toast: FillToast | null
}

/** A notification about a pending order that just filled. */
export interface FillToast {
    /** Incremented for each new toast so views can restart the dismiss timer. */
    id: number
    message: string
    side: TradeSide
}

export const sim = reactive<SimState>({
    stocks: [],
    engine: null,
    eventFeed: [],
    selectedTicker: '',
    loading: false,
    loadError: null,
    loadProgress: null,
    started: false,
    finished: false,
    version: 0,
    toast: null,
})

const EVENT_FEED_CAP = 50

let nextToastId = 1

const ORDER_FILL_LABELS: Record<string, string> = {
    'limit-buy': 'Limit buy filled',
    'limit-sell': 'Limit sell filled',
    'stop-loss': 'Stop-loss triggered',
}

/**
 * Maps a trade executed by a pending limit or stop-loss order to a toast
 * message, or null for direct market trades and synthetic (fake player) trades.
 */
export function fillToastFor(trade: Trade): FillToast | null {
    if (trade.synthetic || !trade.orderKind) return null
    const label = ORDER_FILL_LABELS[trade.orderKind]
    if (!label) return null
    return {
        id: nextToastId++,
        message: `${label}: ${trade.side === 'buy' ? 'bought' : 'sold'} ${trade.shares} ${trade.ticker} @ $${trade.price.toFixed(2)}`,
        side: trade.side,
    }
}

/**
 * Set the stock shown in the main display, persisting the choice. Callers that
 * write `sim.selectedTicker` directly (e.g. the stock list click handler) would
 * otherwise bypass persistence.
 */
export function selectTicker(ticker: string): void {
    sim.selectedTicker = ticker
    setSelectedTicker(ticker)
}

export function resetSim(): void {
    sim.stocks = []
    sim.engine = null
    sim.eventFeed = []
    sim.selectedTicker = ''
    sim.loading = false
    sim.loadError = null
    sim.loadProgress = null
    sim.started = false
    sim.finished = false
    sim.version++
    sim.toast = null
}

export function tickerList(): string[] {
    return availableTickers().filter((t) => t !== 'ALL')
}

export async function startSimulation(tickers: string[], fromMs: number, toMs: number): Promise<void> {
    resetSim()
    sim.loading = true
    sim.loadError = null
    try {
        const stocks = await loadStocks(tickers, fromMs, toMs, (p) => {
            sim.loadProgress = p
        })
        const options: SimulationOptions = { start: fromMs, end: toMs }
        const engine = new Engine(stocks, options)
        const allEvents = stocks.flatMap((s) => s.events)
        engine.setEvents(allEvents)
        sim.stocks = stocks
        sim.engine = engine
        const available = new Set(tickers)
        const remembered = getSelectedTicker()
        sim.selectedTicker = available.has(remembered) ? remembered : (tickers[0] ?? '')
        setSelectedTicker(sim.selectedTicker)
        // Only events at or before the start tick belong in the opening feed; the
        // rest are revealed as the cursor advances so the future stays hidden.
        sim.eventFeed = openingEventFeed(allEvents, fromMs, EVENT_FEED_CAP)

        engine.onTrade((trade) => {
            const toast = fillToastFor(trade)
            if (toast) sim.toast = toast
        })
        engine.onTick((payload) => {
            sim.version++
            if (payload.events.length > 0) {
                // Events fire when the tick reaches them, but stocks can share
                // timestamps, so re-sort the merged feed to keep it newest-first.
                const merged = [...sim.eventFeed, ...payload.events]
                    .sort((a, b) => Date.parse(b.time) - Date.parse(a.time))
                    .slice(0, EVENT_FEED_CAP)
                sim.eventFeed = merged
            }
            if (engine.status === 'finished') sim.finished = true
        })
        engine.onStatus((status) => {
            sim.version++
            if (status === 'finished') sim.finished = true
        })
        sim.started = true
    } catch (err) {
        sim.loadError = err instanceof Error ? err.message : String(err)
    } finally {
        sim.loading = false
        sim.loadProgress = null
    }
}

export function selectedStock(): LoadedStock | null {
    return sim.stocks.find((s) => s.ticker === sim.selectedTicker) ?? null
}

export function tradesForTicker(ticker: string): Trade[] {
    return sim.engine ? sim.engine.trades.filter((t) => t.ticker === ticker) : []
}