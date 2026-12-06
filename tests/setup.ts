/**
 * Jest setup: polyfill IndexedDB and provide test environment globals.
 */
import 'fake-indexeddb/auto'

// Provide the API key env var that the lib reads via import.meta.env.
(globalThis as any).__TEST_ENV__ = {
  VITE_MASSIVE_API_KEY: 'test-api-key'
}