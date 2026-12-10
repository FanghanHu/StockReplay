import type { StockData, RawEventRow, RawStockRow, StockEvent } from './types'

/**
 * Loads stock data for a set of tickers. Vite replaces import.meta.glob with a
 * map of dynamic import functions at build time, so each JSON file is only
 * fetched when its ticker is selected.
 */
const stockModules = import.meta.glob('../data/*.stock.json')
const eventModules = import.meta.glob('../data/*.events.json')

export interface LoadedStock extends StockData {
    /** Total rows in the raw file (before range filtering). */
    totalRows: number
}

export interface LoadProgress {
    loaded: number
    total: number
    ticker: string
}

const HOUR = 3600 * 1000

export function parseIso(iso: string): number {
    return Date.parse(iso)
}

/** Converts raw JSON rows into compact typed arrays plus events. */
export function toStockData(ticker: string, rows: RawStockRow[], events: StockEvent[]): StockData {
    const n = rows.length
    const times = new Float64Array(n)
    const open = new Float64Array(n)
    const high = new Float64Array(n)
    const low = new Float64Array(n)
    const close = new Float64Array(n)
    const volume = new Float64Array(n)
    for (let i = 0; i < n; i++) {
        const r = rows[i]
        times[i] = Date.parse(r.time)
        open[i] = r.Open
        high[i] = r.High
        low[i] = r.Low
        close[i] = r.Close
        volume[i] = r.Volume
    }
    return { ticker, times, open, high, low, close, volume, events }
}

/**
 * Drops rows outside [from, to] (inclusive by bar time) while keeping a few
 * bars before `from` so charts can show context around the start.
 */
export function trimToRange(data: StockData, from: number, to: number, keepBefore = 48): StockData {
    let start = 0
    while (start < data.times.length && data.times[start] < from) start++
    start = Math.max(0, start - keepBefore)
    let end = data.times.length
    while (end > start && data.times[end - 1] > to) end--
    const slice = <T extends Float64Array>(arr: T): T => arr.slice(start, end) as T
    return {
        ticker: data.ticker,
        times: slice(data.times),
        open: slice(data.open),
        high: slice(data.high),
        low: slice(data.low),
        close: slice(data.close),
        volume: slice(data.volume),
        events: data.events.filter((e) => {
            const t = Date.parse(e.time)
            return t >= from && t <= to
        }),
    }
}

export function availableTickers(): string[] {
    return Object.keys(stockModules)
        .map((p) => p.split('/').pop()!.replace('.stock.json', ''))
        .sort()
}

/**
 * Loads the selected tickers' data, trimmed to [from, to]. Reports progress as
 * each ticker finishes. Throws if a ticker has no data file.
 */
export async function loadStocks(
    tickers: string[],
    from: number,
    to: number,
    onProgress?: (p: LoadProgress) => void
): Promise<LoadedStock[]> {
    const results: LoadedStock[] = []
    for (let i = 0; i < tickers.length; i++) {
        const ticker = tickers[i]
        const stockPath = `../data/${ticker}.stock.json`
        const loader = stockModules[stockPath]
        if (!loader) {
            throw new Error(`No stock data file for ${ticker}`)
        }
        const rows = (await loader()) as { default?: RawStockRow[] } | RawStockRow[]
        const stockRows = Array.isArray(rows) ? rows : (rows.default ?? [])
        let events: StockEvent[] = []
        const eventPath = `../data/${ticker}.events.json`
        const eventLoader = eventModules[eventPath]
        if (eventLoader) {
            const loaded = (await eventLoader()) as { default?: RawEventRow[] } | RawEventRow[]
            const rawEvents = Array.isArray(loaded) ? loaded : (loaded.default ?? [])
            events = rawEvents.map((e) => ({
                time: e.time,
                ticker,
                title: e.Title,
                summary: e.summary,
                importance: e.importance,
                links: e.links ?? [],
            }))
            events.sort((a, b) => Date.parse(a.time) - Date.parse(b.time))
        }
        const data = toStockData(ticker, stockRows, events)
        const trimmed = trimToRange(data, from, to) as LoadedStock
        trimmed.totalRows = stockRows.length
        results.push(trimmed)
        onProgress?.({ loaded: i + 1, total: tickers.length, ticker })
        // Yield to the event loop so the progress UI can paint between tickers.
        await new Promise((r) => setTimeout(r, 0))
    }
    return results
}

/** Earliest bar time across all loaded stocks. */
export function earliestTime(stocks: StockData[]): number {
    let min = Infinity
    for (const s of stocks) if (s.times.length) min = Math.min(min, s.times[0])
    return min
}

/** Latest bar time across all loaded stocks. */
export function latestTime(stocks: StockData[]): number {
    let max = -Infinity
    for (const s of stocks) if (s.times.length) max = Math.max(max, s.times[s.times.length - 1])
    return max
}

export { HOUR }