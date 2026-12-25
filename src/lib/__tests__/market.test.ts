import {
    buildTimeline,
    cursorAt,
    lastBarIndexAt,
    lastPriceAt,
    lowerBound,
    mergeSortedTimes,
    priceAt,
} from '../market'
import type { StockSeries } from '../types'

function series(ticker: string, times: number[], closes: number[]): StockSeries {
    return {
        ticker,
        times: Float64Array.from(times),
        open: Float64Array.from(closes),
        high: Float64Array.from(closes),
        low: Float64Array.from(closes),
        close: Float64Array.from(closes),
        volume: Float64Array.from(times.map(() => 1000)),
    }
}

const H = 3600 * 1000
const t = (h: number) => h * H

describe('lowerBound', () => {
    it('returns index of first element >= target', () => {
        const arr = [10, 20, 30, 50]
        expect(lowerBound(arr, 25)).toBe(2)
        expect(lowerBound(arr, 30)).toBe(2)
        expect(lowerBound(arr, 5)).toBe(0)
        expect(lowerBound(arr, 99)).toBe(4)
    })
})

describe('buildTimeline', () => {
    it('merges sorted unique times across stocks in ascending order', () => {
        const a = series('A', [t(1), t(3), t(5)], [1, 2, 3])
        const b = series('B', [t(2), t(3), t(6)], [4, 5, 6])
        const timeline = buildTimeline([a, b])
        expect(Array.from(timeline.times)).toEqual([t(1), t(2), t(3), t(5), t(6)])
        expect(Array.from(timeline.stocks.get('A')!.indices)).toEqual([0, -1, 1, 2, -1])
        expect(Array.from(timeline.stocks.get('B')!.indices)).toEqual([-1, 0, 1, -1, 2])
        expect(timeline.stocks.get('A')!.closes).toEqual([1, null, 2, 3, null])
        expect(timeline.stocks.get('B')!.closes).toEqual([null, 4, 5, null, 6])
    })

    it('computes lastRowIndex as the most recent row at or before each tick', () => {
        const a = series('A', [t(1), t(3)], [10, 20])
        const timeline = buildTimeline([a])
        expect(Array.from(timeline.stocks.get('A')!.lastRowIndex)).toEqual([0, 1])
    })

    it('handles an empty stock list', () => {
        const timeline = buildTimeline([])
        expect(timeline.times.length).toBe(0)
        expect(timeline.stocks.size).toBe(0)
    })
})

describe('cursorAt', () => {
    const a = series('A', [t(1), t(3), t(5)], [10, 20, 30])
    const timeline = buildTimeline([a])

    it('seeks to the first tick at or after the target time', () => {
        expect(cursorAt(timeline, t(1))).toBe(0)
        expect(cursorAt(timeline, t(2))).toBe(1)
        expect(cursorAt(timeline, t(3))).toBe(1)
        expect(cursorAt(timeline, t(5))).toBe(2)
    })

    it('clamps to the last index when the target is beyond the end', () => {
        expect(cursorAt(timeline, t(100))).toBe(2)
    })

    it('returns the first tick for a target before all data', () => {
        expect(cursorAt(timeline, t(0))).toBe(0)
    })

    it('returns -1 for an empty timeline', () => {
        expect(cursorAt(buildTimeline([]), t(0))).toBe(-1)
    })
})

describe('priceAt', () => {
    it('returns the close price of a stock at a shared tick, or null when not traded', () => {
        const a = series('A', [t(1), t(2)], [10, 11])
        const b = series('B', [t(1), t(3)], [5, 6])
        const timeline = buildTimeline([a, b])
        expect(priceAt(timeline, 'A', 0)).toBe(10)
        expect(priceAt(timeline, 'A', 1)).toBe(11)
        expect(priceAt(timeline, 'A', 2)).toBeNull()
        expect(priceAt(timeline, 'B', 0)).toBe(5)
        expect(priceAt(timeline, 'B', 2)).toBe(6)
        expect(priceAt(timeline, 'A', 99)).toBeNull()
    })
})

describe('lastPriceAt', () => {
    it('returns the most recent close at or before the tick', () => {
        const a = series('A', [t(2), t(4)], [10, 20])
        const timeline = buildTimeline([a])
        expect(lastPriceAt(timeline, a, 'A', 0)).toBe(10)
        expect(lastPriceAt(timeline, a, 'A', 1)).toBe(20)
        expect(lastPriceAt(timeline, a, 'A', 99)).toBeNull()
    })
})

describe('mergeSortedTimes', () => {
    it('unions times and merges rows, preferring the override row on conflicts', () => {
        const base = [
            { time: 'a', v: 1 },
            { time: 'b', v: 2 },
        ]
        const overlay = [
            { time: 'b', v: 22 },
            { time: 'c', v: 3 },
        ]
        const merged = mergeSortedTimes(base, overlay, (r) => r.time, (r) => r)
        expect(merged.map((r) => r.time)).toEqual(['a', 'b', 'c'])
        expect(merged[1].v).toBe(22)
    })
})
describe('lastBarIndexAt', () => {
    it('returns the index of the last bar at or before the time', () => {
        const s = series('A', [t(1), t(3), t(5)], [1, 2, 3])
        expect(lastBarIndexAt(s, t(1))).toBe(0)
        expect(lastBarIndexAt(s, t(2))).toBe(0)
        expect(lastBarIndexAt(s, t(4))).toBe(1)
        expect(lastBarIndexAt(s, t(5))).toBe(2)
        expect(lastBarIndexAt(s, t(9))).toBe(2)
    })

    it('returns -1 before the first bar', () => {
        const s = series('A', [t(3), t(5)], [1, 2])
        expect(lastBarIndexAt(s, t(2))).toBe(-1)
        expect(lastBarIndexAt(s, t(0))).toBe(-1)
    })

    it('handles sparse vs dense bar counts (merged-timeline mismatch case)', () => {
        // Sparse stock has bars only at 04:00/13:30; dense stock every hour.
        // A merged tick at 18:30 must resolve to the sparse stock's 13:30 bar,
        // not to the same raw index in the dense stock.
        const sparse = series('S', [t(4), t(13.5), t(20)], [10, 11, 12])
        const dense = series('D', [t(4), t(13.5), t(14), t(15), t(18.5), t(20)], [1, 2, 3, 4, 5, 6])
        expect(lastBarIndexAt(sparse, t(18.5))).toBe(1)
        expect(lastBarIndexAt(dense, t(18.5))).toBe(4)
    })
})
