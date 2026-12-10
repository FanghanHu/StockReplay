import { nextActionInTicks, mulberry32 } from './rng'
import type { Position, Trade, TradeSide } from './types'

export interface TradePlan {
    side: TradeSide
    shares: number
}

export interface Trader {
    readonly name: string
    readonly synthetic: boolean
    cash: number
    positions: Map<string, Position>
    trades: Trade[]
    /** Executes one simulated action at the given tick/time using current prices. No-op when it is not this trader's turn. */
    act(tick: number, time: number, prices: Map<string, number>): void
    netWorth(prices: Map<string, number>): number
    reset(seed?: number): void
}

interface RandomTraderOptions {
    name?: string
    cash?: number
}

/**
 * A fake player that makes one random buy or sell every 1 to 100 ticks.
 * Buys pick a random affordable share count; sells pick a random number of
 * shares it actually holds. Deterministic for a given seed.
 */
export class RandomTrader implements Trader {
    readonly name: string
    readonly synthetic = true
    cash: number
    positions = new Map<string, Position>()
    trades: Trade[] = []
    private readonly seed: number
    private rng: () => number
    private ticksUntilAction = 0

    constructor(seed: number, options: RandomTraderOptions = {}) {
        this.seed = seed >>> 0
        this.name = options.name ?? `Random Trader #${this.seed}`
        this.cash = options.cash ?? 10000
        this.rng = mulberry32(this.seed)
        this.ticksUntilAction = nextActionInTicks(this.rng)
    }

    reset(seed = this.seed): void {
        this.rng = mulberry32(seed >>> 0)
        this.cash = 10000
        this.positions.clear()
        this.trades = []
        this.ticksUntilAction = nextActionInTicks(this.rng)
    }

    act(tick: number, time: number, prices: Map<string, number>): void {
        if (this.ticksUntilAction > 0) {
            this.ticksUntilAction--
            return
        }
        this.ticksUntilAction = nextActionInTicks(this.rng)

        const tickers = Array.from(prices.keys())
        if (tickers.length === 0) return
        const ticker = tickers[Math.floor(this.rng() * tickers.length)]
        const price = prices.get(ticker)!
        const held = this.positions.get(ticker)?.shares ?? 0

        const canBuy = this.cash >= price
        const canSell = held > 0
        if (!canBuy && !canSell) return

        const side: TradeSide = this.rng() < 0.5 && canBuy ? 'buy' : canSell ? 'sell' : 'buy'
        if (side === 'buy' && !canBuy) return
        if (side === 'sell' && !canSell) return

        const shares = side === 'buy'
            ? 1 + Math.floor(this.rng() * Math.floor(this.cash / price))
            : 1 + Math.floor(this.rng() * held)
        if (shares < 1) return

        this.execute(ticker, side, shares, price, tick, time)
    }

    private execute(ticker: string, side: TradeSide, shares: number, price: number, tick: number, time: number): void {
        const trade: Trade = { ticker, side, shares, price, tick, time, synthetic: true }
        if (side === 'buy') {
            const cost = shares * price
            if (cost > this.cash) return
            this.cash -= cost
            const pos = this.positions.get(ticker) ?? { shares: 0, avgCost: 0, realized: 0 }
            pos.avgCost = (pos.avgCost * pos.shares + cost) / (pos.shares + shares)
            pos.shares += shares
            this.positions.set(ticker, pos)
        } else {
            const pos = this.positions.get(ticker)
            if (!pos || shares > pos.shares) return
            this.cash += shares * price
            pos.realized += shares * (price - pos.avgCost)
            pos.shares -= shares
            if (pos.shares === 0) this.positions.delete(ticker)
        }
        this.trades.push(trade)
    }

    netWorth(prices: Map<string, number>): number {
        let worth = this.cash
        for (const [ticker, pos] of this.positions) {
            const price = prices.get(ticker)
            if (price !== undefined) worth += pos.shares * price
        }
        return worth
    }
}

interface JustHoldTraderOptions {
    name?: string
    cash?: number
}

/**
 * A fake player that buys one stock with all of its cash the first time that
 * stock becomes tradable, then never trades again. One instance is created per
 * stock by the engine, so each gets its own all-in position and net worth.
 */
export class JustHoldTrader implements Trader {
    readonly name: string
    readonly synthetic = true
    readonly ticker: string
    cash: number
    positions = new Map<string, Position>()
    trades: Trade[] = []
    private entered = false

    constructor(ticker: string, options: JustHoldTraderOptions = {}) {
        this.ticker = ticker
        this.name = options.name ?? `Just Hold ${ticker}`
        this.cash = options.cash ?? 10000
    }

    reset(): void {
        this.cash = 10000
        this.positions.clear()
        this.trades = []
        this.entered = false
    }

    act(tick: number, time: number, prices: Map<string, number>): void {
        if (this.entered) return
        const price = prices.get(this.ticker)
        if (price === undefined || price <= 0) return
        const shares = Math.floor(this.cash / price)
        if (shares <= 0) return
        this.execute(this.ticker, 'buy', shares, price, tick, time)
        this.entered = true
    }

    private execute(ticker: string, side: TradeSide, shares: number, price: number, tick: number, time: number): void {
        const trade: Trade = { ticker, side, shares, price, tick, time, synthetic: true }
        const cost = shares * price
        this.cash -= cost
        const pos = this.positions.get(ticker) ?? { shares: 0, avgCost: 0, realized: 0 }
        pos.avgCost = (pos.avgCost * pos.shares + cost) / (pos.shares + shares)
        pos.shares += shares
        this.positions.set(ticker, pos)
        this.trades.push(trade)
    }

    netWorth(prices: Map<string, number>): number {
        let worth = this.cash
        for (const [ticker, pos] of this.positions) {
            const price = prices.get(ticker)
            if (price !== undefined) worth += pos.shares * price
        }
        return worth
    }
}