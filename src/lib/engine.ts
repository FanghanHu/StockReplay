import { buildTimeline, cursorAt, priceAt } from './market'
import type { MarketTimeline } from './market'
import { JustHoldTrader, RandomTrader } from './trader'
import type { Trader } from './trader'
import type { OrderKind, StockEvent, StockSeries, SimulationOptions, SimulationStatus, Trade, TradeSide } from './types'
import { STARTING_CASH } from './types'

export interface TickPayload {
    tick: number
    time: number
    /** Close prices for stocks that have a bar at this tick. */
    prices: Map<string, number>
    /** Events published at exactly this tick's timestamp. */
    events: StockEvent[]
}

type TickListener = (payload: TickPayload) => void
type TradeListener = (trade: Trade) => void
type StatusListener = (status: SimulationStatus) => void

interface PendingOrder {
    id: number
    ticker: string
    kind: 'limit-buy' | 'limit-sell' | 'stop-loss'
    triggerPrice: number
    shares: number
    /** Tick index when the order was placed. Orders are only evaluated starting from the next tick. */
    placedAtTick: number
}

interface JustHoldState {
    shares: number
    entryPrice: number
}

/**
 * Drives the replay simulation: a shared timeline of ticks, the player's cash
 * and positions, pending orders, the "just hold" baselines per stock, and any
 * number of synthetic random traders. Pure logic — no Vue, no DOM.
 */
export class Engine {
    readonly timeline: MarketTimeline
    readonly options: SimulationOptions
    status: SimulationStatus = 'running'
    /** Index into the shared timeline of the current bar. -1 before the first tick. */
    tickIndex = -1
    cash = STARTING_CASH
    positions = new Map<string, { shares: number; avgCost: number; realized: number }>()
    trades: Trade[] = []
    pendingOrders: PendingOrder[] = []
    readonly tickers: string[]

    private byTicker = new Map<string, StockSeries>()
    private events: StockEvent[] = []
    /** Per-ticker event runs, sorted ascending by time, with the cursor index. */
    private eventRuns: Array<{ ticker: string; times: number[]; list: StockEvent[]; ptr: number }> = []
    private justHold = new Map<string, JustHoldState>()
    private traders: Trader[] = []
    private nextOrderId = 1
    private tickListeners: TickListener[] = []
    private tradeListeners: TradeListener[] = []
    private statusListeners: StatusListener[] = []

    private stocks: StockSeries[]

    constructor(stocks: StockSeries[], options: SimulationOptions) {
        this.stocks = stocks
        this.timeline = buildTimeline(stocks)
        this.options = options
        this.tickers = stocks.map((s) => s.ticker)
        for (const s of stocks) this.byTicker.set(s.ticker, s)
        this.tickIndex = cursorAt(this.timeline, options.start)
        this.indexEvents()
    }

    // --- state -------------------------------------------------------------

    get currentTime(): number {
        return this.tickIndex >= 0 ? this.timeline.times[this.tickIndex] : this.options.start
    }

    /** Close prices for stocks that have a bar at the current tick. */
    get currentPrices(): Map<string, number> {
        const prices = new Map<string, number>()
        for (const ticker of this.tickers) {
            const price = priceAt(this.timeline, ticker, this.tickIndex)
            if (price !== null) prices.set(ticker, price)
        }
        return prices
    }

    netWorth(): number {
        let worth = this.cash
        const prices = this.currentPrices
        for (const [ticker, pos] of this.positions) {
            worth += pos.shares * (prices.get(ticker) ?? pos.avgCost)
        }
        return worth
    }

    // --- events ------------------------------------------------------------

    onTick(listener: TickListener): void {
        this.tickListeners.push(listener)
    }

    onTrade(listener: TradeListener): void {
        this.tradeListeners.push(listener)
    }

    /** Fires whenever the engine status changes (running/paused/finished). */
    onStatus(listener: StatusListener): void {
        this.statusListeners.push(listener)
    }

    private setStatus(status: SimulationStatus): void {
        if (this.status === status) return
        this.status = status
        for (const listener of this.statusListeners) listener(status)
    }

    /**
     * Replaces the event set. Events may be in any order (they come from
     * several stocks merged together); each ticker's events are used in the
     * order given.
     */
    setEvents(events: StockEvent[]): void {
        this.events = [...events]
        this.indexEvents()
    }

    private lowerBound(times: number[], time: number): number {
        let lo = 0
        let hi = times.length
        while (lo < hi) {
            const mid = (lo + hi) >>> 1
            if (times[mid] < time) lo = mid + 1
            else hi = mid
        }
        return lo
    }

    /**
     * Groups the event set by ticker (each group kept sorted ascending) and
     * positions each ticker's cursor at the first event at or after the
     * simulation start, so earlier events do not surface on the first tick.
     */
    private indexEvents(): void {
        const byTicker = new Map<string, StockEvent[]>()
        for (const e of this.events) {
            let list = byTicker.get(e.ticker)
            if (!list) byTicker.set(e.ticker, (list = []))
            list.push(e)
        }
        this.eventRuns = []
        for (const [ticker, list] of byTicker) {
            list.sort((a, b) => Date.parse(a.time) - Date.parse(b.time))
            const times = list.map((e) => Date.parse(e.time))
            const ptr = Math.max(0, this.lowerBound(times, this.options.start))
            this.eventRuns.push({ ticker, times, list, ptr })
        }
    }

    /** Events published since the last reported tick, up to and including `time`. */
    eventsSince(time: number): StockEvent[] {
        const out: StockEvent[] = []
        for (const run of this.eventRuns) {
            while (run.ptr < run.list.length && run.times[run.ptr] <= time) {
                out.push(run.list[run.ptr])
                run.ptr++
            }
        }
        return out
    }

    // --- lifecycle ---------------------------------------------------------

    pause(): void {
        if (this.status === 'running') this.setStatus('paused')
    }

    resume(): void {
        if (this.status === 'paused') this.setStatus('running')
    }

    /**
     * Advances the simulation one tick. Returns false when the simulation is
     * finished or paused. Fills pending orders, steps traders, then emits.
     */
    tick(): boolean {
        if (this.status !== 'running') return false
        if (this.tickIndex >= this.timeline.times.length - 1 && this.tickIndex !== -1) {
            this.finish()
            return false
        }
        this.tickIndex = this.tickIndex + 1
        if (this.tickIndex >= this.timeline.times.length) {
            this.finish()
            return false
        }
        if (this.timeline.times[this.tickIndex] > this.options.end) {
            this.finish()
            return false
        }
        const time = this.timeline.times[this.tickIndex]
        const prices = this.currentPrices
        // Orders are evaluated after traders act so that a trader's fills in
        // this tick can satisfy an order triggered on the same bar.
        for (const trader of this.traders) trader.act(this.tickIndex, time, prices)
        this.fillOrders(prices)
        const events = this.eventsSince(time)
        for (const listener of this.tickListeners) {
            listener({ tick: this.tickIndex, time, prices, events })
        }
        return true
    }

    private finish(): void {
        if (this.status === 'finished') return
        this.setStatus('finished')
        this.pendingOrders = []
    }

    private fillOrders(prices: Map<string, number>): void {
        const remaining: PendingOrder[] = []
        for (const order of this.pendingOrders) {
            // Orders placed on the current tick only activate from the next
            // tick onward, so a stop-loss set on this bar cannot fire here.
            if (order.placedAtTick === this.tickIndex) {
                remaining.push(order)
                continue
            }
            const price = prices.get(order.ticker)
            if (price === undefined) {
                remaining.push(order)
                continue
            }
            const triggers =
                order.kind === 'limit-buy' ? price <= order.triggerPrice
                : order.kind === 'limit-sell' ? price >= order.triggerPrice
                : price <= order.triggerPrice
            if (!triggers) {
                remaining.push(order)
                continue
            }
            if (order.kind === 'limit-buy') {
                if (order.shares * price <= this.cash) {
                    this.executeTrade(order.ticker, 'buy', order.shares, price, undefined, order.kind)
                }
            } else {
                const held = this.positions.get(order.ticker)?.shares ?? 0
                if (held >= order.shares) {
                    this.executeTrade(order.ticker, 'sell', order.shares, price, undefined, order.kind)
                }
            }
        }
        this.pendingOrders = remaining
    }

    // --- player trading ----------------------------------------------------

    marketBuy(ticker: string, shares: number, note?: string): Trade | null {
        const price = priceAt(this.timeline, ticker, this.tickIndex)
        if (price === null || !Number.isInteger(shares) || shares <= 0 || shares * price > this.cash) return null
        return this.executeTrade(ticker, 'buy', shares, price, note)
    }

    marketSell(ticker: string, shares: number, note?: string): Trade | null {
        const price = priceAt(this.timeline, ticker, this.tickIndex)
        const held = this.positions.get(ticker)?.shares ?? 0
        if (price === null || !Number.isInteger(shares) || shares <= 0 || shares > held) return null
        return this.executeTrade(ticker, 'sell', shares, price, note)
    }

    placeLimitBuy(ticker: string, limitPrice: number, shares: number): PendingOrder | null {
        if (!this.byTicker.has(ticker) || !(limitPrice > 0) || !Number.isInteger(shares) || shares <= 0) return null
        return this.addOrder({ id: this.nextOrderId++, ticker, kind: 'limit-buy', triggerPrice: limitPrice, shares, placedAtTick: this.tickIndex })
    }

    placeLimitSell(ticker: string, limitPrice: number, shares: number): PendingOrder | null {
        if (!this.byTicker.has(ticker) || !(limitPrice > 0) || !Number.isInteger(shares) || shares <= 0) return null
        return this.addOrder({ id: this.nextOrderId++, ticker, kind: 'limit-sell', triggerPrice: limitPrice, shares, placedAtTick: this.tickIndex })
    }

    placeStopLoss(ticker: string, stopPrice: number, shares: number): PendingOrder | null {
        if (!this.byTicker.has(ticker) || !(stopPrice > 0) || !Number.isInteger(shares) || shares <= 0) return null
        return this.addOrder({ id: this.nextOrderId++, ticker, kind: 'stop-loss', triggerPrice: stopPrice, shares, placedAtTick: this.tickIndex })
    }

    private addOrder(order: PendingOrder): PendingOrder {
        this.pendingOrders.push(order)
        return order
    }

    cancelOrder(id: number): boolean {
        const before = this.pendingOrders.length
        this.pendingOrders = this.pendingOrders.filter((o) => o.id !== id)
        return this.pendingOrders.length < before
    }

    private executeTrade(ticker: string, side: TradeSide, shares: number, price: number, note?: string, orderKind?: OrderKind): Trade {
        const trade: Trade = { ticker, side, shares, price, tick: this.tickIndex, time: this.currentTime, note, orderKind }
        if (side === 'buy') {
            const cost = shares * price
            this.cash -= cost
            const pos = this.positions.get(ticker) ?? { shares: 0, avgCost: 0, realized: 0 }
            pos.avgCost = (pos.avgCost * pos.shares + cost) / (pos.shares + shares)
            pos.shares += shares
            this.positions.set(ticker, pos)
        } else {
            const pos = this.positions.get(ticker)!
            this.cash += shares * price
            pos.realized += shares * (price - pos.avgCost)
            pos.shares -= shares
            if (pos.shares === 0) this.positions.delete(ticker)
        }
        this.trades.push(trade)
        for (const listener of this.tradeListeners) listener(trade)
        return trade
    }

    // --- baselines ---------------------------------------------------------

    /** Buys `ticker` with all cash at the most recent price at or before the current tick. */
    justHoldEnter(ticker: string): void {
        if (this.justHold.has(ticker)) return
        const price = this.lastPrice(ticker)
        if (price === null) return
        const shares = Math.floor(STARTING_CASH / price)
        if (shares <= 0) return
        this.justHold.set(ticker, { shares, entryPrice: price })
    }

    justHoldHolding(ticker: string): JustHoldState | null {
        return this.justHold.get(ticker) ?? null
    }

    /** Net worth of the just-hold strategy for `ticker`, or null before its first bar. */
    justHoldNetWorth(ticker: string): number | null {
        const holding = this.justHold.get(ticker)
        if (!holding) return null
        const price = this.lastPrice(ticker)
        return price === null ? holding.shares * holding.entryPrice : holding.shares * price
    }

    private lastPrice(ticker: string): number | null {
        for (let k = this.tickIndex; k >= 0; k--) {
            const price = priceAt(this.timeline, ticker, k)
            if (price !== null) return price
        }
        return null
    }

    // --- synthetic players ---------------------------------------------------

    createRandomTrader(seed: number): RandomTrader {
        const trader = new RandomTrader(seed)
        this.traders.push(trader)
        return trader
    }

    /**
     * Creates one "just hold" fake player per ticker: it buys its stock with
     * all cash the first time the stock trades, then holds forever. The
     * returned traders are stepped by the engine on every tick.
     */
    createJustHoldTraders(): JustHoldTrader[] {
        const traders = this.tickers.map((ticker) => {
            const trader = new JustHoldTrader(ticker)
            this.traders.push(trader)
            return trader
        })
        return traders
    }
}