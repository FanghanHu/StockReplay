/** Persisted player preferences (localStorage), shared between screens. */

const SELECTED_TICKER_KEY = 'stockreplay.selectedTicker'
const DRAFT_TICKERS_KEY = 'stockreplay.draftTickers'

function read(key: string): string {
    try {
        return localStorage.getItem(key) ?? ''
    } catch {
        return ''
    }
}

function write(key: string, value: string): void {
    try {
        localStorage.setItem(key, value)
    } catch {
        // storage can be unavailable (private mode); preference just won't persist
    }
}

/** Ticker of the stock the player last had selected in the simulation. */
export function getSelectedTicker(): string {
    return read(SELECTED_TICKER_KEY)
}

export function setSelectedTicker(ticker: string): void {
    if (!ticker) return
    write(SELECTED_TICKER_KEY, ticker)
}

/** The drafted portfolio (ticker list) from the last start screen visit. */
export function getDraftTickers(): string[] {
    const raw = read(DRAFT_TICKERS_KEY)
    if (!raw) return []
    try {
        const parsed = JSON.parse(raw)
        return Array.isArray(parsed) ? parsed.filter((t) => typeof t === 'string') : []
    } catch {
        return []
    }
}

export function setDraftTickers(tickers: string[]): void {
    write(DRAFT_TICKERS_KEY, JSON.stringify(tickers))
}