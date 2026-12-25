export interface StockEvent {
    time: string
    ticker: string
    title: string
    summary: string
    importance: 'low' | 'medium' | 'high' | 'critical'
    links: string[]
}

export interface StockSeries {
    ticker: string
    times: Float64Array
    open: Float64Array
    high: Float64Array
    low: Float64Array
    close: Float64Array
    volume: Float64Array
}

export interface StockData extends StockSeries {
    events: StockEvent[]
}

export interface RawStockRow {
    time: string
    Open: number
    High: number
    Low: number
    Close: number
    Volume: number
}

export interface RawEventRow {
    time: string
    Title: string
    summary: string
    importance: StockEvent['importance']
    links: string[]
}

export type OrderKind = 'limit-buy' | 'limit-sell' | 'stop-loss'

export interface Order {
    id: number
    ticker: string
    kind: OrderKind
    limitPrice: number
    shares: number
    createdAtTick: number
}

export type TradeSide = 'buy' | 'sell'

export interface Trade {
    ticker: string
    side: TradeSide
    shares: number
    price: number
    tick: number
    time: number
    note?: string
    synthetic?: boolean
    /** Set when the trade was executed by a pending limit or stop-loss order. */
    orderKind?: OrderKind
}

export interface Position {
    shares: number
    avgCost: number
    realized: number
}

export type SimulationStatus = 'running' | 'paused' | 'finished'

export interface SimulationOptions {
    /** Simulation start time (ms epoch). Cursor on every stock moves to the first bar at or after this. */
    start: number
    /** Simulation end time (ms epoch). The simulation finishes after the cursor passes the last bar before this. */
    end: number
}

export const STARTING_CASH = 10000