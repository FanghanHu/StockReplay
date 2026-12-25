<template>
    <div class="status-bar">
        <div class="left">
            <span class="datetime">{{ dateTimeLabel }}</span>
            <span class="worth your-holdings"
                @mouseenter="yourHoldingsOpen = true" @mouseleave="yourHoldingsOpen = false">
                You: <b>{{ money(netWorth) }}</b>
                <span v-if="yourHoldingsOpen" class="holdings-popup">
                    <span class="holdings-title">Your holdings</span>
                    <span class="holdings-desc">
                        Your own portfolio: cash plus every position you hold, valued at the latest price.
                    </span>
                    <span class="holdings-row"><span>Cash</span><b>{{ money(cash) }}</b></span>
                    <span v-for="pos in yourPositions" :key="pos.ticker" class="holdings-row">
                        <span>{{ pos.ticker }} × {{ pos.shares }}</span>
                        <b :class="pos.price >= pos.avgCost ? 'up' : 'down'">{{ money(pos.shares * pos.price) }}</b>
                    </span>
                    <span v-if="yourPositions.length === 0" class="holdings-empty">No positions yet</span>
                    <span class="holdings-foot">{{ tradeCount }} trade{{ tradeCount === 1 ? '' : 's' }} made · realized {{ money(realizedPnl) }}</span>
                </span>
            </span>
            <span v-for="hold in holdRows" :key="hold.ticker" class="worth hold"
                @mouseenter="openedHold = hold.ticker" @mouseleave="openedHold = null">
                Hold {{ hold.ticker }}: <b :class="hold.delta >= 0 ? 'up' : 'down'">{{ money(hold.worth) }}</b>
                <span v-if="openedHold === hold.ticker" class="holdings-popup">
                    <span class="holdings-title">Just hold {{ hold.ticker }}</span>
                    <span class="holdings-desc">
                        A fake player that buys {{ hold.ticker }} with all of its cash the first
                        time the stock trades, then never sells.
                    </span>
                    <span class="holdings-row"><span>Cash</span><b>{{ money(hold.cash) }}</b></span>
                    <span class="holdings-row"><span>{{ hold.ticker }} × {{ hold.shares }}</span>
                        <b :class="hold.price !== null && hold.price >= hold.avgCost ? 'up' : 'down'">
                            {{ hold.price !== null ? money(hold.shares * hold.price) : '—' }}
                        </b>
                    </span>
                    <span class="holdings-foot">bought at avg ${{ hold.avgCost.toFixed(2) }} · {{ hold.tradeCount }} trade{{ hold.tradeCount === 1 ? '' : 's' }} made</span>
                </span>
            </span>
            <span v-if="randomTrader !== null" class="worth random"
                title="Fake player making one random trade every 1-100 ticks"
                @mouseenter="holdingsOpen = true" @mouseleave="holdingsOpen = false">
                Random: <b :class="randomTrader >= 10000 ? 'up' : 'down'">{{ money(randomTrader) }}</b>
                <span v-if="holdingsOpen" class="holdings-popup">
                    <span class="holdings-title">Random trader holdings</span>
                    <span class="holdings-desc">
                        A fake player that trades randomly. there are no strategies or logic behind its trades, but it can be fun to watch how it performs.
                    </span>
                    <span class="holdings-row"><span>Cash</span><b>{{ money(randomHoldings?.cash ?? 0) }}</b></span>
                    <span v-for="pos in randomHoldings?.positions ?? []" :key="pos.ticker" class="holdings-row">
                        <span>{{ pos.ticker }} × {{ pos.shares }}</span>
                        <b :class="pos.price >= pos.avgCost ? 'up' : 'down'">{{ money(pos.shares * pos.price) }}</b>
                    </span>
                    <span v-if="(randomHoldings?.positions.length ?? 0) === 0" class="holdings-empty">No positions yet</span>
                    <span class="holdings-foot">{{ randomHoldings?.tradeCount ?? 0 }} trades made</span>
                </span>
            </span>
        </div>
        <div class="right">
            <button type="button" class="restart" @click="$emit('restart')">Restart</button>
            <button type="button" :disabled="finished" @click="$emit('toggle-pause')">
                {{ paused ? 'Resume' : 'Pause' }}
            </button>
            <label class="speed">
                {{ speed.toFixed(1) }}x
                <input type="range" min="0.1" max="10" step="0.1" :value="speed"
                    @input="$emit('update:speed', Number(($event.target as HTMLInputElement).value))" />
            </label>
        </div>
    </div>
</template>

<script setup lang="ts">
    import { computed, ref } from 'vue'
    import { sim, type JustHoldTraderHoldings, type RandomTraderHoldings } from './store'
    import { formatDateTime, formatMoney as money } from '../../lib/format'

    const props = defineProps<{
        speed: number
        paused: boolean
        finished: boolean
        randomTrader: number | null
        randomHoldings: RandomTraderHoldings | null
        justHoldHoldings: JustHoldTraderHoldings[]
    }>()

    defineEmits<{
        (e: 'restart'): void
        (e: 'toggle-pause'): void
        (e: 'update:speed', value: number): void
    }>()

    const holdingsOpen = ref(false)
    const openedHold = ref<string | null>(null)
    const yourHoldingsOpen = ref(false)

    const cash = computed(() => {
        void sim.version
        return sim.engine ? sim.engine.cash : 0
    })

    /** Open player positions with the latest price, biggest value first. */
    const yourPositions = computed(() => {
        void sim.version
        const engine = sim.engine
        if (!engine) return []
        const prices = engine.currentPrices
        return Array.from(engine.positions.entries())
            .map(([ticker, pos]) => ({
                ticker,
                shares: pos.shares,
                avgCost: pos.avgCost,
                price: prices.get(ticker) ?? pos.avgCost,
            }))
            .sort((a, b) => b.shares * b.price - a.shares * a.price)
    })

    const tradeCount = computed(() => {
        void sim.version
        return sim.engine ? sim.engine.trades.filter((t) => !t.synthetic).length : 0
    })

    const realizedPnl = computed(() => {
        void sim.version
        const engine = sim.engine
        if (!engine) return 0
        let realized = 0
        for (const pos of engine.positions.values()) realized += pos.realized
        return realized
    })

    // version dependency keeps the bar reactive to engine ticks.
    const dateTimeLabel = computed(() => {
        void sim.version
        return sim.engine ? formatDateTime(sim.engine.currentTime) : ''
    })

    const netWorth = computed(() => {
        void sim.version
        return sim.engine ? sim.engine.netWorth() : 0
    })

    const holdRows = computed(() => {
        void sim.version
        if (!sim.engine) return []
        return props.justHoldHoldings
            .filter((h) => h.ticker === sim.selectedTicker && h.shares > 0)
            .map((h) => {
                const worth = h.cash + (h.price !== null ? h.shares * h.price : 0)
                return {
                    ticker: h.ticker,
                    worth,
                    delta: worth - 10000,
                    cash: h.cash,
                    shares: h.shares,
                    avgCost: h.avgCost,
                    price: h.price,
                    tradeCount: h.tradeCount,
                }
            })
            .sort((a, b) => b.worth - a.worth)
    })
</script>

<style scoped>
    .status-bar {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 1rem;
        padding: 0.5rem 0.75rem;
        background: #102a43;
        color: #f0f4f8;
        border-radius: 6px;
        flex-wrap: wrap;
    }

    .left,
    .right {
        display: flex;
        align-items: center;
        gap: 1rem;
        flex-wrap: wrap;
    }

    .datetime {
        font-weight: 600;
    }

    .worth.hold {
        font-size: 0.9rem;
        position: relative;
        cursor: help;
    }

    .worth.your-holdings {
        position: relative;
        cursor: help;
    }

    .worth.random {
        position: relative;
        cursor: help;
    }

    .holdings-popup {
        position: absolute;
        top: 100%;
        right: 0;
        margin-top: 6px;
        min-width: 220px;
        background: #1c3d5a;
        border: 1px solid #486581;
        border-radius: 6px;
        padding: 0.5rem 0.7rem;
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
        font-size: 0.85rem;
        text-align: left;
        z-index: 50;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
        cursor: default;
    }

    .holdings-title {
        font-weight: 700;
        border-bottom: 1px solid #486581;
        padding-bottom: 0.25rem;
        margin-bottom: 0.15rem;
    }

    .holdings-desc {
        opacity: 0.8;
        font-size: 0.78rem;
        line-height: 1.3;
        margin-bottom: 0.25rem;
    }

    .holdings-row {
        display: flex;
        justify-content: space-between;
        gap: 1rem;
    }

    .holdings-empty {
        opacity: 0.7;
        font-style: italic;
    }

    .holdings-foot {
        border-top: 1px solid #486581;
        padding-top: 0.25rem;
        margin-top: 0.15rem;
        opacity: 0.8;
        font-size: 0.75rem;
    }

    .up {
        color: #7ce38b;
    }

    .down {
        color: #ff8a80;
    }

    .right button {
        padding: 0.25rem 0.7rem;
        border-radius: 4px;
        border: 1px solid #486581;
        background: #243b53;
        color: #f0f4f8;
        cursor: pointer;
    }

    .right button:disabled {
        opacity: 0.45;
        cursor: not-allowed;
    }

    .restart {
        border-color: #f0af44 !important;
    }

    .speed {
        display: flex;
        align-items: center;
        gap: 0.4rem;
        font-size: 0.9rem;
    }
</style>