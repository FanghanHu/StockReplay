/**
 * IndexedDB wrapper for caching stock bar data.
 */

import type { BarRecord } from './types'

const DB_NAME = 'stockreplay'
const DB_VERSION = 1
const STORE_NAME = 'hourlyBars'

let dbPromise: Promise<IDBDatabase> | null = null

function openDB(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION)

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'Timestamp' })
          store.createIndex('Ticker', 'Ticker', { unique: false })
          store.createIndex('Timestamp', 'Timestamp', { unique: false })
        }
      }

      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  }
  return dbPromise
}

/**
 * Get all cached bars for a ticker within a timestamp range (inclusive).
 * @param ticker - stock ticker symbol
 * @param fromTs - start timestamp in ms
 * @param toTs - end timestamp in ms
 * @returns array of cached bar records
 */
export async function getBarsInRange(ticker: string, fromTs: number, toTs: number): Promise<BarRecord[]> {
  const db = await openDB()

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const store = tx.objectStore(STORE_NAME)
    const results: BarRecord[] = []

    // Use getAll to fetch all records, then filter in memory.
    // This avoids potential issues with index cursors in fake-indexeddb.
    const request = store.getAll()

    request.onsuccess = (event) => {
      const allRecords = (event.target as IDBRequest<BarRecord[]>).result || []
      for (const record of allRecords) {
        if (record.Ticker === ticker && record.Timestamp >= fromTs && record.Timestamp <= toTs) {
          results.push(record)
        }
      }
    }

    tx.oncomplete = () => resolve(results)
    tx.onerror = () => reject(tx.error)
  })
}

/**
 * Store an array of bar records, keyed by Timestamp (duplicates overwrite).
 * @param bars - array of bar records to store
 */
export async function putBars(bars: BarRecord[]): Promise<void> {
  if (!bars || bars.length === 0) return

  const db = await openDB()

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)

    for (const bar of bars) {
      store.put(bar)
    }

    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

/**
 * Clear cached bars for a specific ticker, or all bars if no ticker is specified.
 * @param ticker - optional ticker symbol to delete; if omitted, clears everything
 */
export async function clearBars(ticker?: string): Promise<void> {
  const db = await openDB()

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)

    if (ticker) {
      // Delete all records matching the given ticker using the Ticker index.
      const index = store.index('Ticker')
      const request = index.openCursor(IDBKeyRange.only(ticker))

      request.onsuccess = (event) => {
        const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result
        if (cursor) {
          cursor.delete()
          cursor.continue()
        }
      }
    } else {
      store.clear()
    }

    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}