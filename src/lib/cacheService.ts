/**
 * Cache-aware service that combines IndexedDB storage with the Massive API.
 *
 * Given a request (ticker + date range), it:
 *   1. Checks IndexedDB for data already cached in the requested range.
 *   2. Computes the "gaps" — portions of the range not yet cached.
 *   3. Fetches only the missing portions from the API.
 *   4. Stores the new data in IndexedDB.
 *   5. Returns a unified response containing all data for the requested range.
 */

import { getBarsInRange, putBars } from './db'
import { fetchHourlyBars } from './api'
import type { BarRecord, DateGap, StockDataResponse } from './types'

const MS_PER_DAY = 24 * 60 * 60 * 1000

/**
 * Convert a YYYY-MM-DD date string to a UTC millisecond timestamp.
 */
function dateToTimestamp(dateStr: string): number {
  return Date.parse(`${dateStr}T00:00:00Z`)
}

/**
 * Convert a UTC millisecond timestamp to a YYYY-MM-DD date string.
 */
function timestampToDate(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10)
}

/**
 * Compute the missing date ranges (gaps) for a request, given cached timestamps.
 *
 * A gap exists when there is no cached data covering a contiguous span of the
 * requested range. We use a 1-day tolerance: if the cache contains data within
 * 1 day of a gap boundary, we consider it covered (avoids fetching tiny slivers
 * of data at the edges of the range).
 *
 * @param fromTs - requested start timestamp (ms)
 * @param toTs - requested end timestamp (ms)
 * @param cachedTimestamps - sorted array of cached timestamps
 * @returns list of missing date ranges
 */
function computeGaps(fromTs: number, toTs: number, cachedTimestamps: number[]): DateGap[] {
  if (cachedTimestamps.length === 0) {
    return [{ from: timestampToDate(fromTs), to: timestampToDate(toTs) }]
  }

  const gaps: DateGap[] = []
  let gapStart = fromTs

  for (const ts of cachedTimestamps) {
    // If there's a jump larger than 1 day between cached points, there's a gap
    if (ts - gapStart > MS_PER_DAY) {
      gaps.push({
        from: timestampToDate(gapStart),
        to: timestampToDate(ts)
      })
    }
    gapStart = ts
  }

  // Trailing gap: from the last cached point to the end of the requested range
  if (toTs - gapStart > MS_PER_DAY) {
    gaps.push({
      from: timestampToDate(gapStart),
      to: timestampToDate(toTs)
    })
  }

  return gaps
}

/**
 * Fetch stock data with cache-aware gap filling.
 *
 * @param ticker - stock ticker symbol
 * @param fromDate - start date, YYYY-MM-DD
 * @param toDate - end date, YYYY-MM-DD
 */
export async function getStockData(ticker: string, fromDate: string, toDate: string): Promise<StockDataResponse> {
  const fromTs = dateToTimestamp(fromDate)
  // Extend toTs to include the full end day (up to midnight of the next day)
  // so that hourly bars occurring during the toDate are included.
  const toTs = dateToTimestamp(toDate) + MS_PER_DAY

  // 1. Check what's already cached in the requested range
  const cached = await getBarsInRange(ticker, fromTs, toTs)
  const cachedTimestamps = cached.map((r) => r.Timestamp).sort((a, b) => a - b)

  // 2. Compute missing portions of the request
  const gaps = computeGaps(fromTs, toTs, cachedTimestamps)

  // 3. Fetch only the missing portions from the API
  let fetched: BarRecord[] = []
  let lastStatus = 'OK'

  for (const gap of gaps) {
    const response = await fetchHourlyBars(ticker, gap.from, gap.to)
    lastStatus = response.status
    fetched = fetched.concat(response.results)
  }

  // 4. Store the newly fetched data in IndexedDB
  await putBars(fetched)

  // 5. Build the unified response: cached + newly fetched, deduplicated by Timestamp
  const byTimestamp = new Map<number, BarRecord>()
  for (const record of cached) {
    byTimestamp.set(record.Timestamp, record)
  }
  for (const record of fetched) {
    byTimestamp.set(record.Timestamp, record)
  }

  const results = Array.from(byTimestamp.values()).sort((a, b) => a.Timestamp - b.Timestamp)

  return {
    status: lastStatus,
    results,
    resultsCount: results.length,
    fromCache: cached.length,
    fetched: fetched.length,
    gaps
  }
}