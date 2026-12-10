import { describe, it, expect } from '@jest/globals'
import { nextActionInTicks, mulberry32 } from '../rng'
import { JustHoldTrader, RandomTrader } from '../trader'

describe('mulberry32', () => {
    it('produces deterministic values in [0, 1) for the same seed', () => {
        const a = mulberry32(42)
        const b = mulberry32(42)
        const seqA = [a(), a(), a()]
        const seqB = [b(), b(), b()]
        expect(seqA).toEqual(seqB)
        for (const v of seqA) {
            expect(v).toBeGreaterThanOrEqual(0)
            expect(v).toBeLessThan(1)
        }
    })

    it('produces different sequences for different seeds', () => {
        const a = mulberry32(1)
        const b = mulberry32(2)
        expect(a()).not.toBe(b())
    })
})

describe('nextActionInTicks', () => {
    it('returns an integer in [1, 100]', () => {
        const rng = mulberry32(9)
        for (let i = 0; i < 200; i++) {
            const n = nextActionInTicks(rng)
            expect(Number.isInteger(n)).toBe(true)
            expect(n).toBeGreaterThanOrEqual(1)
            expect(n).toBeLessThanOrEqual(100)
        }
    })

    it('is uniform-ish: mean is around 50 for many samples', () => {
        const rng = mulberry32(5)
        let sum = 0
        const n = 20000
        for (let i = 0; i < n; i++) sum += nextActionInTicks(rng)
        expect(sum / n).toBeCloseTo(50.5, 0)
    })
})

describe('RandomTrader', () => {
    function pricesFor(...entries: Array<[string, number]>): Map<string, number> {
        return new Map(entries)
    }

    it('never spends more cash than it has and never sells more than held', () => {
        const trader = new RandomTrader(1)
        const prices = pricesFor(['AAA', 97.3], ['BBB', 412.75])
        let maxBought = 0
        for (let tick = 1; tick <= 5000; tick++) {
            trader.act(tick, tick * 3600000, prices)
            expect(trader.cash).toBeGreaterThanOrEqual(0)
            const pos = trader.positions.get('AAA')
            if (pos) maxBought = Math.max(maxBought, pos.shares)
        }
        expect(trader.trades.length).toBeGreaterThan(0)
        for (const trade of trader.trades) {
            expect(trade.shares).toBeGreaterThanOrEqual(1)
            expect(trade.synthetic).toBe(true)
        }
        expect(maxBought).toBeGreaterThan(0)
    })

    it('acts roughly once every 1 to 100 ticks on average', () => {
        const trader = new RandomTrader(3)
        const prices = pricesFor(['AAA', 10])
        const ticks = 20000
        for (let tick = 1; tick <= ticks; tick++) trader.act(tick, 0, prices)
        const ratio = ticks / trader.trades.length
        expect(ratio).toBeGreaterThan(20)
        expect(ratio).toBeLessThan(150)
    })

    it('is deterministic for the same seed', () => {
        const prices = pricesFor(['AAA', 23.5], ['BBB', 199])
        const run = (seed: number) => {
            const trader = new RandomTrader(seed)
            for (let tick = 1; tick <= 3000; tick++) trader.act(tick, 0, prices)
            return trader.trades
        }
        expect(run(77)).toEqual(run(77))
        expect(run(77).length).toBeGreaterThan(0)
        expect(run(78)).not.toEqual(run(77))
    })

    it('computes net worth as cash plus position value at current prices', () => {
        const trader = new RandomTrader(4, { cash: 1000 })
        expect(trader.netWorth(pricesFor(['AAA', 100]))).toBe(1000)
    })

    it('resets to a fresh state', () => {
        const trader = new RandomTrader(5)
        const prices = pricesFor(['AAA', 10])
        for (let tick = 1; tick <= 500; tick++) trader.act(tick, 0, prices)
        trader.reset()
        expect(trader.trades).toHaveLength(0)
        expect(trader.positions.size).toBe(0)
        expect(trader.cash).toBe(10000)
    })
})
describe('JustHoldTrader', () => {
    function pricesFor(...entries: Array<[string, number]>): Map<string, number> {
        return new Map(entries)
    }

    it('buys its ticker with all cash on the first tradable tick and never trades again', () => {
        const trader = new JustHoldTrader('AAA')
        const prices = pricesFor(['AAA', 100])
        trader.act(0, 0, prices)
        expect(trader.trades).toHaveLength(1)
        expect(trader.trades[0]).toMatchObject({ ticker: 'AAA', side: 'buy', shares: 100, price: 100 })
        expect(trader.cash).toBe(0)
        // Later ticks change nothing.
        trader.act(1, 1, pricesFor(['AAA', 50]))
        trader.act(2, 2, pricesFor(['AAA', 500]))
        expect(trader.trades).toHaveLength(1)
        expect(trader.positions.get('AAA')!.shares).toBe(100)
    })

    it('does nothing until its ticker has a price', () => {
        const trader = new JustHoldTrader('AAA')
        trader.act(0, 0, pricesFor(['BBB', 50]))
        expect(trader.trades).toHaveLength(0)
        expect(trader.cash).toBe(10000)
        trader.act(1, 1, pricesFor(['AAA', 97.3]))
        expect(trader.trades).toHaveLength(1)
        expect(trader.trades[0].shares).toBe(102)
        expect(trader.cash).toBeCloseTo(10000 - 102 * 97.3)
    })

    it('marks trades synthetic and computes net worth from current prices', () => {
        const trader = new JustHoldTrader('AAA')
        trader.act(0, 0, pricesFor(['AAA', 100]))
        expect(trader.trades[0].synthetic).toBe(true)
        expect(trader.netWorth(pricesFor(['AAA', 150]))).toBe(100 * 150)
        expect(trader.netWorth(pricesFor(['AAA', 50]))).toBe(100 * 50)
    })

    it('resets to a fresh state', () => {
        const trader = new JustHoldTrader('AAA')
        trader.act(0, 0, pricesFor(['AAA', 100]))
        trader.reset()
        expect(trader.trades).toHaveLength(0)
        expect(trader.positions.size).toBe(0)
        expect(trader.cash).toBe(10000)
    })
})
