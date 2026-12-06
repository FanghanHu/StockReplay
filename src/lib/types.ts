/**
 * Shared types for stock bar data.
 *
 * Records are stored with proper field names:
 *   Timestamp  - Unix millisecond timestamp for the start of the bar window
 *   Open       - Opening price
 *   High       - Highest price
 *   Low        - Lowest price
 *   Close      - Closing price
 *   Volume     - Trading volume
 *   VWAP       - Volume weighted average price
 *   TradeCount - Number of transactions in the bar window
 *   Ticker     - Stock ticker symbol
 */

/** A single stock bar record with proper field names. */
export interface BarRecord {
  Timestamp: number
  Open: number
  High: number
  Low: number
  Close: number
  Volume: number
  VWAP: number
  TradeCount: number
  Ticker: string
}

/** Raw bar object as returned by the Massive.com API. */
export interface RawBar {
  t: number
  o: number
  h: number
  l: number
  c: number
  v: number
  vw: number
  n: number
}

/** A date range gap that needs to be fetched from the API. */
export interface DateGap {
  from: string
  to: string
}

/** Unified response returned by the cache-aware service. */
export interface StockDataResponse {
  status: string
  results: BarRecord[]
  resultsCount: number
  fromCache: number
  fetched: number
  gaps: DateGap[]
}