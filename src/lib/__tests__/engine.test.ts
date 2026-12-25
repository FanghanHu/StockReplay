import { Engine } from '../engine'
import type { StockEvent, StockSeries } from '../types'

function makeSeries(ticker: string, rows: Array<{ t: number; o: number; h: number; l: number; c: number; v?: number }>): StockSeries {
    return {
        ticker,
        times: Float64Array.from(rows.map((r) => r.t)),
        open: Float64Array.from(rows.map((r) => r.o)),
        high: Float64Array.from(rows.map((r) => r.h)),
        low: Float64Array.from(rows.map((r) => r.l)),
        close: Float64Array.from(rows.map((r) => r.c)),
        volume: Float64Array.from(rows.map((r) => r.v ?? 1000)),
    }
}

const H = 3600 * 1000
const t = (h: number) => h * H

function ev(timeMs: number, ticker: string, title = 'Event', importance: StockEvent['importance'] = 'medium'): StockEvent {
    return { time: new Date(timeMs).toISOString(), ticker, title, summary: 'summary', importance, links: [] }
}

function buildEngine() {
    const aaa = makeSeries('AAA', [
        { t: t(1), o: 100, h: 105, l: 99, c: 104 },
        { t: t(2), o: 104, h: 106, l: 98, c: 99 },
        { t: t(3), o: 99, h: 110, l: 99, c: 108 },
        { t: t(4), o: 108, h: 109, l: 100, c: 101 },
    ])
    const bbb = makeSeries('BBB', [
        { t: t(2), o: 50, h: 52, l: 49, c: 51 },
        { t: t(4), o: 51, h: 55, l: 50, c: 54 },
    ])
    return new Engine([aaa, bbb], { start: t(1), end: t(4) + 1 })
}

describe('Engine setup', () => {
    it('starts with 10,000 USD, no positions, and a running status', () => {
        const engine = buildEngine()
        expect(engine.cash).toBe(10000)
        expect(engine.positions.size).toBe(0)
        expect(engine.trades).toHaveLength(0)
        expect(engine.status).toBe('running')
    })

    it('seeks the cursor to the first tick at or after the start time', () => {
        const engine = buildEngine()
        expect(engine.tickIndex).toBe(0)
        expect(engine.currentTime).toBe(t(1))
        expect(engine.currentPrices.get('AAA')).toBe(104)
        expect(engine.currentPrices.has('BBB')).toBe(false)
    })

    it('computes net worth as cash plus position value', () => {
        const engine = buildEngine()
        expect(engine.netWorth()).toBe(10000)
        engine.marketBuy('AAA', 10)
        expect(engine.cash).toBe(10000 - 1040)
        expect(engine.netWorth()).toBe(10000)
    })
})

describe('Engine market orders', () => {
    it('buys at the current close, records the trade and updates the position', () => {
        const engine = buildEngine()
        const trade = engine.marketBuy('AAA', 5, 'entry')
        expect(trade).not.toBeNull()
        expect(trade!.side).toBe('buy')
        expect(trade!.shares).toBe(5)
        expect(trade!.price).toBe(104)
        expect(trade!.note).toBe('entry')
        expect(engine.positions.get('AAA')).toEqual({ shares: 5, avgCost: 104, realized: 0 })
        expect(engine.trades).toHaveLength(1)
    })

    it('rejects invalid buys', () => {
        const engine = buildEngine()
        expect(engine.marketBuy('ZZZ', 1)).toBeNull()
        expect(engine.marketBuy('AAA', 0)).toBeNull()
        expect(engine.marketBuy('AAA', -5)).toBeNull()
        expect(engine.marketBuy('BBB', 1)).toBeNull()
        expect(engine.cash).toBe(10000)
    })

    it('rejects a buy that exceeds available cash', () => {
        const engine = buildEngine()
        expect(engine.marketBuy('AAA', 200)).toBeNull()
        expect(engine.cash).toBe(10000)
    })

    it('averages the cost basis when adding to a position', () => {
        const engine = buildEngine()
        engine.marketBuy('AAA', 10)
        engine.tick()
        engine.tick()
        expect(engine.currentPrices.get('AAA')).toBe(108)
        engine.marketBuy('AAA', 10)
        const pos = engine.positions.get('AAA')!
        expect(pos.shares).toBe(20)
        expect(pos.avgCost).toBeCloseTo((10 * 104 + 10 * 108) / 20)
    })

    it('sells at the current close and realizes profit', () => {
        const engine = buildEngine()
        engine.marketBuy('AAA', 10)
        engine.tick()
        engine.tick()
        const trade = engine.marketSell('AAA', 4)
        expect(trade!.price).toBe(108)
        expect(engine.cash).toBe(10000 - 1040 + 4 * 108)
        expect(engine.positions.get('AAA')!.shares).toBe(6)
        expect(engine.positions.get('AAA')!.realized).toBeCloseTo(4 * (108 - 104))
    })

    it('drops the position entry when the last shares are sold', () => {
        const engine = buildEngine()
        engine.marketBuy('AAA', 3)
        engine.marketSell('AAA', 3)
        expect(engine.positions.size).toBe(0)
    })

    it('rejects invalid sells', () => {
        const engine = buildEngine()
        engine.marketBuy('AAA', 3)
        expect(engine.marketSell('AAA', 4)).toBeNull()
        expect(engine.marketSell('BBB', 1)).toBeNull()
        expect(engine.marketSell('AAA', 0)).toBeNull()
        expect(engine.positions.get('AAA')!.shares).toBe(3)
    })
})

describe('Engine pending orders', () => {
    it('fills a limit-buy when the price drops to or below the limit', () => {
        const engine = buildEngine()
        const order = engine.placeLimitBuy('AAA', 100, 5)
        expect(order).not.toBeNull()
        expect(engine.pendingOrders).toHaveLength(1)
        engine.tick()
        expect(engine.trades).toHaveLength(1)
        expect(engine.trades[0].price).toBe(99)
        expect(engine.trades[0].shares).toBe(5)
        expect(engine.positions.get('AAA')!.shares).toBe(5)
        expect(engine.pendingOrders).toHaveLength(0)
    })

    it('cancels a limit-buy that cannot be afforded when it triggers', () => {
        const engine = buildEngine()
        engine.marketBuy('AAA', 90)
        const cashBefore = engine.cash
        engine.placeLimitBuy('AAA', 100, 20)
        engine.tick()
        engine.tick()
        expect(engine.trades).toHaveLength(1)
        expect(engine.cash).toBe(cashBefore)
        expect(engine.pendingOrders).toHaveLength(0)
    })

    it('fills a limit-sell when the price rises to or above the limit', () => {
        const engine = buildEngine()
        engine.marketBuy('AAA', 10)
        engine.placeLimitSell('AAA', 107, 4)
        engine.tick()
        expect(engine.trades).toHaveLength(1)
        engine.tick()
        expect(engine.trades).toHaveLength(2)
        expect(engine.trades[1].price).toBe(108)
        expect(engine.positions.get('AAA')!.shares).toBe(6)
    })

    it('cancels a limit-sell that cannot be covered when it triggers', () => {
        const engine = buildEngine()
        engine.marketBuy('AAA', 2)
        engine.placeLimitSell('AAA', 90, 5)
        engine.tick()
        engine.tick()
        engine.tick()
        expect(engine.trades).toHaveLength(1)
        expect(engine.positions.get('AAA')!.shares).toBe(2)
        expect(engine.pendingOrders).toHaveLength(0)
    })

    it('triggers a stop-loss when the price falls to or below the stop', () => {
        const engine = buildEngine()
        engine.marketBuy('AAA', 10)
        engine.placeStopLoss('AAA', 105, 10)
        engine.tick()
        expect(engine.trades).toHaveLength(2)
        expect(engine.trades[1].price).toBe(99)
        expect(engine.positions.size).toBe(0)
        expect(engine.pendingOrders).toHaveLength(0)
    })

    it('does not trigger a stop-loss that the price never reaches', () => {
        const engine = buildEngine()
        engine.marketBuy('AAA', 10)
        engine.placeStopLoss('AAA', 90, 10)
        while (engine.tick()) { /* advance */ }
        expect(engine.trades).toHaveLength(1)
        expect(engine.positions.get('AAA')!.shares).toBe(10)
    })

    it('cancels a stop-loss whose shares were sold by other means', () => {
        const engine = buildEngine()
        engine.marketBuy('AAA', 5)
        engine.placeStopLoss('AAA', 100, 10)
        engine.marketSell('AAA', 5)
        engine.tick()
        engine.tick()
        expect(engine.trades).toHaveLength(2)
        expect(engine.pendingOrders).toHaveLength(0)
    })

    it('does not fill an order on the same tick it was placed', () => {
        const engine = buildEngine()
        // The limit-buy at 100 is placed while the current tick-0 close is
        // 104. It must not fill on tick 0; the first tick advances to t(2)
        // where the close is 99, so it fills there at 99.
        engine.placeLimitBuy('AAA', 100, 2)
        engine.tick()
        expect(engine.trades).toHaveLength(1)
        expect(engine.trades[0].price).toBe(99)
        expect(engine.trades[0].shares).toBe(2)
    })

    it('rejects orders with invalid inputs', () => {
        const engine = buildEngine()
        expect(engine.placeLimitBuy('ZZZ', 10, 1)).toBeNull()
        expect(engine.placeLimitBuy('AAA', -1, 1)).toBeNull()
        expect(engine.placeLimitBuy('AAA', 10, 0)).toBeNull()
        expect(engine.placeLimitSell('AAA', 10, 1.5)).toBeNull()
        expect(engine.placeStopLoss('AAA', 10, 0)).toBeNull()
        expect(engine.placeStopLoss('ZZZ', 10, 1)).toBeNull()
    })

    it('cancels a specific order by id', () => {
        const engine = buildEngine()
        const order = engine.placeLimitBuy('AAA', 90, 1)!
        engine.placeLimitSell('AAA', 300, 1)
        expect(engine.cancelOrder(order.id)).toBe(true)
        expect(engine.cancelOrder(9999)).toBe(false)
        expect(engine.pendingOrders).toHaveLength(1)
    })

    it('expires pending orders when the simulation ends', () => {
        const engine = buildEngine()
        engine.placeLimitBuy('AAA', 1, 1)
        while (engine.tick()) { /* advance to the end */ }
        expect(engine.status).toBe('finished')
        expect(engine.pendingOrders).toHaveLength(0)
    })
})

describe('Engine ticks and lifecycle', () => {
    it('advances one tick per call and finishes after the last bar', () => {
        const engine = buildEngine()
        const times: number[] = []
        while (engine.tick()) {
            times.push(engine.currentTime)
        }
        expect(times).toEqual([t(2), t(3), t(4)])
        expect(engine.status).toBe('finished')
        expect(engine.tick()).toBe(false)
    })

    it('respects the end time: no ticks past the last bar at or before end', () => {
        const aaa = makeSeries('AAA', [
            { t: t(1), o: 100, h: 100, l: 100, c: 100 },
            { t: t(2), o: 100, h: 100, l: 100, c: 100 },
            { t: t(5), o: 100, h: 100, l: 100, c: 100 },
        ])
        const engine = new Engine([aaa], { start: t(1), end: t(2) })
        const times: number[] = []
        while (engine.tick()) {
            times.push(engine.currentTime)
        }
        expect(times).toEqual([t(2)])
    })

    it('emits tick events with the new prices and events since the last tick', () => {
        const engine = buildEngine()
        const seen: Array<{ tick: number; aaa: number | null; events: string[] }> = []
        engine.setEvents([ev(0, 'AAA', 'E-before-start'), ev(t(2), 'AAA', 'E1'), ev(t(3), 'BBB', 'E2')])
        engine.onTick((payload) => {
            seen.push({
                tick: payload.tick,
                aaa: payload.prices.get('AAA') ?? null,
                events: payload.events.map((e) => e.title),
            })
        })
        while (engine.tick()) { /* advance */ }
        // eventsSince() emits each event on the first tick at or after it, so
        // an event timestamped t(2) surfaces on tick 1 (time t(2)).
        expect(seen).toEqual([
            { tick: 1, aaa: 99, events: ['E1'] },
            { tick: 2, aaa: 108, events: ['E2'] },
            { tick: 3, aaa: 101, events: [] },
        ])
    })

    it('reports only events that fall within the simulation window when set after construction', () => {
        const engine = buildEngine()
        engine.setEvents([ev(t(0), 'AAA', 'E-before-start'), ev(t(3), 'AAA', 'E-after')])
        const seen: string[][] = []
        engine.onTick((payload) => seen.push(payload.events.map((e) => e.title)))
        while (engine.tick()) { /* advance */ }
        expect(seen).toEqual([[], ['E-after'], []])
    })

    it('reports interleaved events from several stocks even when the merged list is not time-sorted', () => {
        const engine = buildEngine()
        // Merged as-is from per-stock lists: AAA's whole run precedes BBB's.
        engine.setEvents([
            ev(t(1), 'AAA', 'AAA-1'),
            ev(t(3), 'AAA', 'AAA-2'),
            ev(t(2), 'BBB', 'BBB-1'),
        ])
        const seen: string[][] = []
        engine.onTick((payload) => seen.push(payload.events.map((e) => e.title)))
        while (engine.tick()) { /* advance */ }
        // BBB has no bar at t(1), so AAA-1 and BBB-1 surface on the first tick.
        // Before the fix, BBB-1 was swallowed because AAA's run came first in
        // the merged list and held the single shared cursor.
        expect(seen).toEqual([['AAA-1', 'BBB-1'], ['AAA-2'], []])
    })

    it('emits trade events on every executed trade', () => {
        const engine = buildEngine()
        const seen: string[] = []
        engine.onTrade((trade) => seen.push(`${trade.side} ${trade.shares} ${trade.ticker} @ ${trade.price}`))
        engine.marketBuy('AAA', 1)
        engine.marketSell('AAA', 1)
        expect(seen).toEqual(['buy 1 AAA @ 104', 'sell 1 AAA @ 104'])
    })

    it('marks trades from pending orders with the order kind', () => {
        const engine = buildEngine()
        expect(engine.marketBuy('AAA', 1)!.orderKind).toBeUndefined()
        engine.placeLimitBuy('AAA', 100, 2)
        engine.tick()
        expect(engine.trades.at(-1)!.orderKind).toBe('limit-buy')
    })

    it('marks a stop-loss fill with the order kind', () => {
        const engine = buildEngine()
        engine.marketBuy('AAA', 10)
        engine.placeStopLoss('AAA', 105, 10)
        engine.tick()
        expect(engine.trades.at(-1)!.orderKind).toBe('stop-loss')
    })

    it('marks a limit-sell fill with the order kind', () => {
        const engine = buildEngine()
        engine.marketBuy('AAA', 10)
        engine.placeLimitSell('AAA', 107, 4)
        engine.tick()
        engine.tick()
        expect(engine.trades.at(-1)!.orderKind).toBe('limit-sell')
    })

    it('emits status changes so the UI can restart its tick loop on resume', () => {
        const engine = buildEngine()
        const seen: string[] = []
        engine.onStatus((status) => seen.push(status))
        engine.pause()
        engine.resume()
        engine.pause()
        engine.resume()
        while (engine.tick()) { /* advance to the end */ }
        expect(seen).toEqual(['paused', 'running', 'paused', 'running', 'finished'])
    })

    it('does not emit a status event when the status is unchanged', () => {
        const engine = buildEngine()
        const seen: string[] = []
        engine.onStatus((status) => seen.push(status))
        engine.pause()
        engine.pause()
        engine.resume()
        expect(seen).toEqual(['paused', 'running'])
    })

    it('pauses and resumes', () => {
        const engine = buildEngine()
        engine.pause()
        expect(engine.status).toBe('paused')
        engine.resume()
        expect(engine.status).toBe('running')
        expect(engine.tick()).toBe(true)
    })

    it('rejects ticks while paused', () => {
        const engine = buildEngine()
        engine.pause()
        expect(engine.tick()).toBe(false)
    })
})

describe('Engine just-hold baseline', () => {
    it('buys the stock with all cash at the first tradable price and holds', () => {
        const engine = buildEngine()
        engine.justHoldEnter('AAA')
        const hold = engine.justHoldNetWorth('AAA')
        const shares = Math.floor(10000 / 104)
        expect(engine.justHoldHolding('AAA')!.shares).toBe(shares)
        expect(hold).toBe(shares * 104)
        engine.tick()
        engine.tick()
        expect(engine.justHoldNetWorth('AAA')).toBe(shares * 108)
    })

    it('is null until the stock has traded once', () => {
        const engine = buildEngine()
        expect(engine.justHoldNetWorth('BBB')).toBeNull()
        engine.tick()
        engine.justHoldEnter('BBB')
        const shares = Math.floor(10000 / 51)
        expect(engine.justHoldHolding('BBB')!.shares).toBe(shares)
        expect(engine.justHoldNetWorth('BBB')).toBe(shares * 51)
    })

    it('uses the most recent price when the stock has no bar at the current tick', () => {
        const engine = buildEngine()
        engine.tick()
        engine.justHoldEnter('BBB')
        while (engine.tick()) {
            if (engine.status === 'finished') break
        }
        const shares = Math.floor(10000 / 51)
        expect(engine.justHoldNetWorth('BBB')).toBe(shares * 54)
    })
})

describe('Engine random trader integration', () => {
    function longSeriesEngine() {
        const rows = []
        for (let i = 1; i <= 300; i++) {
            rows.push({ t: t(i), o: 100, h: 101, l: 99, c: 100 + (i % 7) })
        }
        return new Engine([makeSeries('AAA', rows)], { start: t(1), end: t(300) })
    }

    it('runs a seeded trader alongside the simulation without affecting the player', () => {
        const engine = longSeriesEngine()
        const trader = engine.createRandomTrader(42)
        while (engine.tick()) {
            if (engine.status === 'finished') break
        }
        expect(trader.trades.length).toBeGreaterThan(0)
        for (const trade of trader.trades) {
            expect(trade.synthetic).toBe(true)
        }
        expect(engine.cash).toBe(10000)
        expect(engine.trades).toHaveLength(0)
    })

    it('two engines with the same seed produce identical trader behavior', () => {
        const engineA = longSeriesEngine()
        const engineB = longSeriesEngine()
        const a = engineA.createRandomTrader(7)
        const b = engineB.createRandomTrader(7)
        while (engineA.tick()) {
            if (engineA.status === 'finished') break
        }
        while (engineB.tick()) {
            if (engineB.status === 'finished') break
        }
        expect(a.trades.length).toBeGreaterThan(0)
        expect(a.trades).toEqual(b.trades)
    })
})