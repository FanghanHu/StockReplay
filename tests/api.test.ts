/**
 * Regression tests for the Massive API integration and cache layer.
 *
 * These tests hit the real Massive.com API using the key from .env.
 * NOTE: The free tier has rate limits (~5 requests/minute). If tests fail
 * with "API error: ERROR", wait for the rate limit window to reset.
 *
 * Test ticker: TSM
 */

import 'fake-indexeddb/auto'
import { getStockData } from '../src/lib/cacheService'
import { clearBars } from '../src/lib/db'
import { readFileSync } from 'fs'
import { resolve } from 'path'

// Load the API key from .env for tests.
function loadEnvKey(): void {
  try {
    const envPath = resolve(process.cwd(), '.env')
    const content = readFileSync(envPath, 'utf-8')
    const match = content.match(/^VITE_MASSIVE_API_KEY=(.+)$/m)
    if (match) {
      (globalThis as any).__TEST_ENV__.VITE_MASSIVE_API_KEY = match[1].trim()
    }
  } catch {
    // If .env is missing, tests will fail with an auth error.
  }
}

loadEnvKey()

// Helper: find the most recent weekday (Mon-Fri) that is at least `minDaysAgo` days ago.
function tradingDayAgo(minDaysAgo: number): string {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() - minDaysAgo)
  const day = d.getUTCDay()
  if (day === 0) d.setUTCDate(d.getUTCDate() - 2) // Sunday -> Friday
  if (day === 6) d.setUTCDate(d.getUTCDate() - 1) // Saturday -> Friday
  return d.toISOString().slice(0, 10)
}

describe('Massive API integration', () => {
  const TICKER = 'TSM'
  const oneWeekAgo = tradingDayAgo(7)

  beforeAll(async () => {
    // Clear TSM data from IndexedDB before running tests.
    await clearBars('TSM')
  })

  afterAll(async () => {
    // Clean up TSM data after tests.
    await clearBars('TSM')
  })

  test('fetches a single day of data from one week ago and returns more than 10 rows', async () => {
    const result = await getStockData(TICKER, oneWeekAgo, oneWeekAgo)

    expect(result.status).toBeDefined()
    expect(result.results.length).toBeGreaterThan(10)
    expect(result.fetched).toBeGreaterThan(0)

    // Verify records have proper field names.
    const first = result.results[0]
    expect(first).toHaveProperty('Timestamp')
    expect(first).toHaveProperty('Open')
    expect(first).toHaveProperty('High')
    expect(first).toHaveProperty('Low')
    expect(first).toHaveProperty('Close')
    expect(first).toHaveProperty('Volume')
    expect(first).toHaveProperty('VWAP')
    expect(first).toHaveProperty('TradeCount')
    expect(first).toHaveProperty('Ticker')
    expect(first.Ticker).toBe(TICKER)
  })

  test('reads from IndexedDB cache without hitting the API on a repeat request', async () => {
    // The previous test already cached one week ago's data.
    // Fire the exact same request — it should be served entirely from cache.
    const result = await getStockData(TICKER, oneWeekAgo, oneWeekAgo)

    expect(result.fetched).toBe(0)
    expect(result.fromCache).toBeGreaterThan(10)
    expect(result.results.length).toBeGreaterThan(10)
  })

  test('fetches only the missing day when requesting a partial range', async () => {
    // We already have one week ago cached. Request a 2-day range:
    // [oneWeekAgo, oneWeekAgo + 1 day]. The first day is cached,
    // so only the second day should be fetched from the API.
    const twoDaysAgo = tradingDayAgo(6)

    const result = await getStockData(TICKER, oneWeekAgo, twoDaysAgo)

    // The gap computation should identify exactly one missing day.
    expect(result.gaps.length).toBe(1)
    expect(result.fetched).toBeGreaterThan(0)

    // The cached day should not have been re-fetched.
    expect(result.fromCache).toBeGreaterThan(0)

    // Total results should cover both days.
    expect(result.results.length).toBeGreaterThan(10)
  })
})