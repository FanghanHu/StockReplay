import type { StockSeries } from './types'

/**
 * The simulation runs on a single shared timeline: the union of bar times
 * across all selected stocks, ascending. Each tick advances one index on this
 * timeline; a stock may not have data for every tick.
 */
export interface StockTimelineIndex {
    /** For each timeline tick, the row index in the stock's own arrays, or -1 when the stock has no bar at that tick. */
    indices: Int32Array
    /** For each timeline tick, the most recent row index at or before that tick, or -1 when the stock has no bar yet. */
    lastRowIndex: Int32Array
    /** Close prices aligned to the timeline; null where the stock has no bar at that tick. */
    closes: Array<number | null>
}

export interface MarketTimeline {
    /** Shared ascending bar times (ms epoch). */
    times: Float64Array
    /** Per-ticker index into the shared timeline. */
    stocks: Map<string, StockTimelineIndex>
}

/** First index where arr[i] >= target. arr must be ascending. */
export function lowerBound(arr: ArrayLike<number>, target: number): number {
    let lo = 0
    let hi = arr.length
    while (lo < hi) {
        const mid = (lo + hi) >>> 1
        if (arr[mid] < target) lo = mid + 1
        else hi = mid
    }
    return lo
}

/**
 * Builds the shared timeline for a set of stock series. Every row's time
 * contributes a tick; the resulting per-ticker index arrays let the engine
 * resolve prices and detect events in O(1).
 */
export function buildTimeline(stocks: StockSeries[]): MarketTimeline {
    const allTimes: number[] = []
    for (const s of stocks) {
        for (let i = 0; i < s.times.length; i++) allTimes.push(s.times[i])
    }
    allTimes.sort((a, b) => a - b)
    const uniqueTimes: number[] = []
    for (const t of allTimes) {
        if (uniqueTimes.length === 0 || uniqueTimes[uniqueTimes.length - 1] !== t) uniqueTimes.push(t)
    }
    const times = Float64Array.from(uniqueTimes)

    const map = new Map<string, StockTimelineIndex>()
    for (const s of stocks) {
        const indices = new Int32Array(times.length).fill(-1)
        const lastRowIndex = new Int32Array(times.length).fill(-1)
        const closes: Array<number | null> = new Array(times.length).fill(null)
        let rowPtr = 0
        let last = -1
        for (let k = 0; k < times.length; k++) {
            while (rowPtr < s.times.length && s.times[rowPtr] <= times[k]) {
                if (s.times[rowPtr] === times[k]) {
                    indices[k] = rowPtr
                    closes[k] = s.close[rowPtr]
                }
                last = rowPtr
                rowPtr++
            }
            lastRowIndex[k] = last
        }
        map.set(s.ticker, { indices, lastRowIndex, closes })
    }
    return { times, stocks: map }
}

/**
 * The shared timeline index for a wall-clock time: the first tick at or after
 * `time`, clamped to the timeline. Returns -1 only for an empty timeline.
 */
export function cursorAt(timeline: MarketTimeline, time: number): number {
    if (timeline.times.length === 0) return -1
    const at = lowerBound(timeline.times, time)
    return Math.min(at, timeline.times.length - 1)
}

/**
 * Index of the last bar of `stock` at or before a wall-clock time, or -1 when
 * the stock has no bar yet. Stock files can have different bar counts per day
 * (sparse vs dense hourly pulls), so per-stock lookups must go through time,
 * never through a merged-timeline index.
 */
export function lastBarIndexAt(stock: { times: ArrayLike<number> }, time: number): number {
    const times = stock.times
    let lo = 0
    let hi = times.length - 1
    let idx = -1
    while (lo <= hi) {
        const mid = (lo + hi) >> 1
        if (times[mid] <= time) {
            idx = mid
            lo = mid + 1
        } else {
            hi = mid - 1
        }
    }
    return idx
}

/** Close price of `ticker` at a shared timeline tick, or null when the stock has no bar there. */
export function priceAt(timeline: MarketTimeline, ticker: string, tick: number): number | null {
    const idx = timeline.stocks.get(ticker)
    if (!idx || tick < 0 || tick >= idx.closes.length) return null
    return idx.closes[tick]
}

/** Most recent close of `ticker` at or before a timeline tick, or null when the stock has not traded yet. */
export function lastPriceAt(timeline: MarketTimeline, series: StockSeries, ticker: string, tick: number): number | null {
    const idx = timeline.stocks.get(ticker)
    if (!idx || tick < 0 || tick >= idx.lastRowIndex.length) return null
    const row = idx.lastRowIndex[tick]
    return row >= 0 ? series.close[row] : null
}

/**
 * Merges two row collections sorted by `keyOf`, deduplicating on the key.
 * Rows from `overlay` win when both collections contain the same key.
 */
export function mergeSortedTimes<T>(
    base: readonly T[],
    overlay: readonly T[],
    keyOf: (row: T) => string,
    valueOf: (row: T) => T
): T[] {
    const merged = new Map<string, T>()
    for (const row of base) merged.set(keyOf(row), valueOf(row))
    for (const row of overlay) merged.set(keyOf(row), valueOf(row))
    return Array.from(merged.values()).sort((a, b) => (keyOf(a) < keyOf(b) ? -1 : 1))
}