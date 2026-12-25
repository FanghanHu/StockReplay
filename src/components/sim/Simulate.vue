<template>
    <div class="simulate" v-if="sim.engine">
        <StatusBar :speed="speed" :paused="paused" :finished="sim.finished" :random-trader="randomTraderWorth"
            :random-holdings="randomTraderHoldings" :just-hold-holdings="justHoldHoldings"
            @restart="$emit('restart')" @toggle-pause="togglePause" @update:speed="speed = $event" />

        <div class="layout">
            <aside class="col stocks-col">
                <StockList @select="selectTicker" />
            </aside>

            <main class="col main-col">
                <StockChart v-model="chartRange" :stock="selected!" :cursor="cursor" :window-size="windowSize"
                    :trades="selectedTrades" :events="selectedEvents" />
                <StockInfo :stock-ticker="sim.selectedTicker" />
                <EventFeed />
            </main>

            <aside class="col trade-col">
                <TradePanel />
            </aside>
        </div>

        <div v-if="sim.finished" class="finished-banner">
            Simulation finished — you ended with {{ formatMoney(finalWorth) }}.
            <button type="button" @click="$emit('restart')">Play again</button>
        </div>

        <Toast />
    </div>
</template>

<script setup lang="ts">
    import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
    import { sim, selectedStock, selectTicker, type ChartRange, type JustHoldTraderHoldings, type RandomTraderHoldings } from './store'
    import StatusBar from './StatusBar.vue'
    import StockList from './StockList.vue'
    import StockChart from './StockChart.vue'
    import StockInfo from './StockInfo.vue'
    import EventFeed from './EventFeed.vue'
    import TradePanel from './TradePanel.vue'
    import Toast from './Toast.vue'
    import { JustHoldTrader, RandomTrader } from '../../lib/trader'
    import { lastBarIndexAt } from '../../lib/market'
    import { formatMoney } from '../../lib/format'

    defineEmits<{ (e: 'restart'): void }>()

    const speed = ref(1)
    const paused = ref(false)
    let timer: number | null = null
    let randomTrader: RandomTrader | null = null
    let justHoldTraders: JustHoldTrader[] = []
    const randomTraderWorth = ref<number | null>(null)
    /** Snapshot of the random trader's holdings for the status bar hover tooltip. */
    const randomTraderHoldings = ref<RandomTraderHoldings | null>(null)
    /** Snapshots of the per-stock just-hold fake players for their hover tooltips. */
    const justHoldHoldings = ref<JustHoldTraderHoldings[]>([])
    const finalWorth = ref(0)
    const chartRange = ref<ChartRange>('month')

    const selected = computed(() => selectedStock())
    /**
     * The engine's tick index refers to the shared merged timeline, but the
     * chart indexes the selected stock's own bars. Map the current tick time
     * onto the stock's bar index (last bar at or before the tick) so the chart
     * cursor lines up even when stocks have different bar counts per day.
     */
    const cursor = computed(() => {
        void sim.version
        const engine = sim.engine
        const s = selected.value
        if (!engine || !s || s.times.length === 0) return -1
        return lastBarIndexAt(s, engine.currentTime)
    })

    const RANGE_MS: Record<ChartRange, number> = {
        day: 24 * 3600 * 1000,
        week: 7 * 24 * 3600 * 1000,
        month: 30 * 24 * 3600 * 1000,
        max: Infinity,
    }

    /**
     * Window length in bars: the number of bars whose timestamps fall within
     * the selected range, counted back from the cursor. Works for both daily
     * and hourly data because it measures wall-clock time, not bar counts.
     */
    const windowSize = computed(() => {
        const s = selected.value
        if (!s || s.times.length === 0) return 100
        const span = RANGE_MS[chartRange.value]
        if (!Number.isFinite(span)) return s.times.length
        const end = Math.min(cursor.value, s.times.length - 1)
        if (end < 0) return s.times.length
        const cutoff = s.times[end] - span
        let start = 0
        while (start < s.times.length && s.times[start] < cutoff) start++
        return Math.max(2, end - start + 1)
    })

    const selectedTrades = computed(() => {
        void sim.version
        return sim.engine ? sim.engine.trades.filter((t) => t.ticker === sim.selectedTicker) : []
    })

    const selectedEvents = computed(() => {
        void sim.version
        const ticker = sim.selectedTicker
        return sim.stocks.flatMap((s) => (s.ticker === ticker ? s.events : []))
    })

    function tickPeriodMs(): number {
        // 1x = 1 tick per second; the slider scales from 0.1x to 10x.
        return Math.round(1000 / speed.value)
    }

    function step(): void {
        const engine = sim.engine
        if (!engine || engine.status !== 'running') return
        const advanced = engine.tick()
        if (randomTrader) {
            const prices = currentPrices()
            randomTraderWorth.value = randomTrader.netWorth(prices)
            randomTraderHoldings.value = snapshotHoldings(randomTrader, prices)
        }
        if (justHoldTraders.length > 0) {
            const prices = currentPrices()
            justHoldHoldings.value = justHoldTraders.map((t) => snapshotJustHold(t, prices))
        }
        const status: string = engine.status
        if (!advanced || status === 'finished') {
            finalWorth.value = engine.netWorth()
            stopLoop()
            paused.value = true
        }
    }

    function currentPrices(): Map<string, number> {
        const prices = new Map<string, number>()
        const engine = sim.engine
        if (!engine) return prices
        for (const stock of sim.stocks) {
            const idx = engine.timeline.stocks.get(stock.ticker)?.indices[engine.tickIndex] ?? -1
            if (idx >= 0) prices.set(stock.ticker, stock.close[idx])
        }
        return prices
    }

    /** Copies the trader's positions into a plain snapshot for display. */
    function snapshotHoldings(trader: RandomTrader, prices: Map<string, number>): RandomTraderHoldings {
        const positions = Array.from(trader.positions.entries())
            .map(([ticker, pos]) => ({
                ticker,
                shares: pos.shares,
                avgCost: pos.avgCost,
                price: prices.get(ticker) ?? pos.avgCost,
            }))
            .sort((a, b) => b.shares * b.price - a.shares * a.price)
        return { cash: trader.cash, positions, tradeCount: trader.trades.length }
    }

    /** Copies a just-hold trader's single position into a plain snapshot. */
    function snapshotJustHold(trader: JustHoldTrader, prices: Map<string, number>): JustHoldTraderHoldings {
        const pos = trader.positions.get(trader.ticker)
        return {
            ticker: trader.ticker,
            cash: trader.cash,
            shares: pos?.shares ?? 0,
            avgCost: pos?.avgCost ?? 0,
            price: prices.get(trader.ticker) ?? null,
            tradeCount: trader.trades.length,
        }
    }

    function startLoop(): void {
        stopLoop()
        timer = window.setInterval(step, tickPeriodMs())
    }

    function stopLoop(): void {
        if (timer !== null) {
            window.clearInterval(timer)
            timer = null
        }
    }

    function togglePause(): void {
        const engine = sim.engine
        if (!engine || sim.finished) return
        if (engine.status === 'running') {
            engine.pause()
            paused.value = true
            stopLoop()
        } else if (engine.status === 'paused') {
            engine.resume()
            paused.value = false
            startLoop()
        }
    }

    onMounted(() => {
        const engine = sim.engine
        if (!engine) return
        // The random trader is a fake player: one random trade every 1-100 ticks.
        // Its seed changes each run so its actions differ between restarts.
        randomTrader = engine.createRandomTrader((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0)
        randomTraderWorth.value = 10000
        // One just-hold fake player per stock: all cash in on the first bar, then hold.
        justHoldTraders = engine.createJustHoldTraders()
        justHoldHoldings.value = justHoldTraders.map((t) => snapshotJustHold(t, currentPrices()))
        startLoop()
    })

    onBeforeUnmount(stopLoop)

    // Speed changes take effect immediately.
    watch(speed, () => {
        if (timer !== null && !paused.value && !sim.finished) startLoop()
    })

    // Keep the local paused flag and tick loop in sync with engine status.
    // The engine emits status changes (including resumes triggered when the
    // trade modal closes), so the game restarts automatically then too.
    watch(
        () => {
            void sim.version
            return sim.engine?.status
        },
        (status) => {
            if (!status || sim.finished) return
            if (status === 'paused') {
                paused.value = true
                stopLoop()
            } else if (status === 'running') {
                paused.value = false
                startLoop()
            }
        }
    )
</script>

<style scoped>
    .simulate {
        display: flex;
        flex-direction: column;
        gap: 0.6rem;
        padding: 0.6rem;
        height: 100vh;
        box-sizing: border-box;
    }

    .layout {
        display: grid;
        grid-template-columns: 220px 1fr 260px;
        gap: 0.6rem;
        flex: 1;
        min-height: 0;
    }

    .col {
        display: flex;
        flex-direction: column;
        gap: 0.6rem;
        min-height: 0;
        min-width: 0;
    }

    .main-col {
        overflow: hidden;
    }

    .stocks-col {
        min-height: 0;
    }

    .finished-banner {
        padding: 0.6rem;
        background: #33301a;
        border: 1px solid #f0af44;
        border-radius: 6px;
        display: flex;
        gap: 0.8rem;
        align-items: center;
        justify-content: center;
        color: #ffe082;
    }

    .finished-banner button {
        padding: 0.3rem 0.9rem;
        border-radius: 4px;
        border: 1px solid #b26a00;
        background: #f0af44;
        color: #33280a;
        font-weight: 700;
        cursor: pointer;
    }
</style>