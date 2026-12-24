import type { StockEvent } from './types'

/**
 * Newest-first opening event feed for a simulation. Events after `fromMs` are
 * excluded so the feed does not reveal news the cursor has not reached yet;
 * the engine surfaces those as the simulation advances.
 */
export function openingEventFeed(
    events: StockEvent[],
    fromMs: number,
    cap: number
): StockEvent[] {
    return events
        .filter((e) => Date.parse(e.time) <= fromMs)
        .sort((a, b) => Date.parse(b.time) - Date.parse(a.time))
        .slice(0, cap)
}