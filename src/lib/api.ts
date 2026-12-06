/**
 * Massive.com API client for stock aggregate bars.
 *
 * Maps the raw API response fields to proper names:
 *   t  -> Timestamp   (Unix millisecond timestamp for the start of the bar window)
 *   o  -> Open        (opening price)
 *   h  -> High        (highest price)
 *   l  -> Low         (lowest price)
 *   c  -> Close       (closing price)
 *   v  -> Volume      (trading volume)
 *   vw -> VWAP        (volume weighted average price)
 *   n  -> TradeCount  (number of transactions in the bar window)
 */

import type { BarRecord, RawBar } from './types'

const BASE_URL = 'https://api.massive.com'

/**
 * Read the API key from the environment.
 * Works in both Vite (import.meta.env) and Jest (globalThis.__TEST_ENV__).
 */
function getApiKey(): string {
  try {
    if (import.meta && import.meta.env) {
      return import.meta.env.VITE_MASSIVE_API_KEY
    }
  } catch {
    // import.meta not available (e.g. Jest node environment)
  }
  return (globalThis as any).__TEST_ENV__?.VITE_MASSIVE_API_KEY
}

/**
 * Map a raw API result object to a record with proper field names.
 */
function mapRecord(raw: RawBar, ticker: string): BarRecord {
  return {
    Timestamp: raw.t,
    Open: raw.o,
    High: raw.h,
    Low: raw.l,
    Close: raw.c,
    Volume: raw.v,
    VWAP: raw.vw,
    TradeCount: raw.n,
    Ticker: ticker
  }
}

/** Result returned by fetchHourlyBars. */
export interface FetchResult {
  status: string
  results: BarRecord[]
  resultsCount: number
  next_url?: string
}

/**
 * Fetch hourly aggregate bars for a ticker over a date range.
 *
 * Endpoint: GET /v2/aggs/ticker/{stocksTicker}/range/{multiplier}/{timespan}/{from}/{to}
 *
 * @param ticker - stock ticker symbol (e.g. AAPL)
 * @param fromDate - start date, YYYY-MM-DD
 * @param toDate - end date, YYYY-MM-DD
 */
export async function fetchHourlyBars(ticker: string, fromDate: string, toDate: string): Promise<FetchResult> {
  const apiKey = getApiKey()
  const url = `${BASE_URL}/v2/aggs/ticker/${ticker}/range/1/hour/${fromDate}/${toDate}?apiKey=${apiKey}`

  const response = await fetch(url)
  const data = await response.json()

  if (data.status !== 'OK' && data.status !== 'DELAYED') {
    throw new Error(`API error: ${data.status || response.statusText}`)
  }

  const results: BarRecord[] = (data.results || []).map((raw: RawBar) => mapRecord(raw, ticker))

  return {
    status: data.status,
    results,
    resultsCount: data.resultsCount ?? results.length,
    next_url: data.next_url
  }
}