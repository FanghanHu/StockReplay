<template>
    <div class="stock-list">
        <div class="list-header">Stocks</div>
        <div class="list-body">
            <button v-for="row in rows" :key="row.ticker" type="button" class="row"
                :class="{ held: row.held, traded: row.traded, selected: row.ticker === sim.selectedTicker }"
                @click="$emit('select', row.ticker)">
                <div class="row-top">
                    <span class="ticker">{{ row.ticker }}</span>
                    <span class="change" :class="row.changePct >= 0 ? 'up' : 'down'">
                        {{ row.changePct >= 0 ? '+' : '' }}{{ row.changePct.toFixed(2) }}%
                    </span>
                </div>
                <Sparkline :points="row.spark" :up="row.changePct >= 0" />
                <div class="row-bottom">
                    <span v-if="row.heldShares > 0" class="badge held-badge">{{ row.heldShares }} sh</span>
                    <span v-else-if="row.traded" class="badge traded-badge">traded</span>
                    <span class="price">{{ row.price !== null ? `$${row.price.toFixed(2)}` : '—' }}</span>
                </div>
            </button>
        </div>
    </div>
</template>

<script setup lang="ts">
    import { computed } from 'vue'
    import { sim } from './store'
    import { lastBarIndexAt } from '../../lib/market'
    import type { LoadedStock } from '../../lib/dataLoader'
    import Sparkline from './Sparkline.vue'

    defineEmits<{ (e: 'select', ticker: string): void }>()

    interface Row {
        ticker: string
        held: boolean
        traded: boolean
        heldShares: number
        price: number | null
        changePct: number
        spark: number[]
    }

    const rows = computed<Row[]>(() => {
        void sim.version
        const engine = sim.engine
        if (!engine) return []
        const heldTickers = new Set(engine.positions.keys())
        const tradedTickers = new Set(engine.trades.map((t) => t.ticker))

        const built = sim.stocks.map((stock) => {
            // engine.tickIndex indexes the merged timeline, not this stock's
            // bars; map the tick time onto the stock's own bar index so sparse
            // stocks (fewer bars per day) show the right price.
            const cursor = sim.engine ? lastBarIndexAt(stock, sim.engine.currentTime) : -1
            const price = cursor >= 0 ? stock.close[cursor] : null
            const from = Math.max(0, cursor - 23)
            const spark = cursor >= 0 ? Array.from(stock.close.slice(from, cursor + 1)) : []
            // The change matches the sparkline window: from the first bar shown
            // in the mini graph to the latest close, not just the last tick.
            const windowStart = spark.length > 0 ? spark[0] : null
            const changePct = price !== null && windowStart ? ((price - windowStart) / windowStart) * 100 : 0
            const pos = engine.positions.get(stock.ticker)
            return {
                ticker: stock.ticker,
                held: heldTickers.has(stock.ticker),
                traded: tradedTickers.has(stock.ticker),
                heldShares: pos?.shares ?? 0,
                price,
                changePct,
                spark,
            }
        })

        // Held first, then previously traded, then everything else; alphabetical within groups.
        const rank = (r: Row) => (r.held ? 0 : r.traded ? 1 : 2)
        built.sort((a, b) => rank(a) - rank(b) || a.ticker.localeCompare(b.ticker))
        return built
    })
</script>

<style scoped>
    .stock-list {
        display: flex;
        flex-direction: column;
        border: 1px solid #2c4a6e;
        border-radius: 6px;
        overflow: hidden;
        height: 100%;
        background: #10233c;
    }

    .list-header {
        padding: 0.4rem 0.6rem;
        background: #16304f;
        font-weight: 600;
        border-bottom: 1px solid #2c4a6e;
        color: #e0e6f0;
    }

    .list-body {
        overflow-y: auto;
        flex: 1;
    }

    .row {
        display: block;
        width: 100%;
        text-align: left;
        padding: 0.4rem 0.6rem;
        border: none;
        border-bottom: 1px solid #1d3a5c;
        background: #10233c;
        color: #e0e6f0;
        cursor: pointer;
    }

    .row:hover {
        background: #16304f;
    }

    .row.held {
        background: #12352b;
    }

    .row.traded {
        background: #33301a;
    }

    .row.selected {
        outline: 2px solid #f0af44;
        outline-offset: -2px;
    }

    .row-top {
        display: flex;
        justify-content: space-between;
        font-weight: 600;
    }

    .up {
        color: #4dd0a5;
    }

    .down {
        color: #ff8a80;
    }

    .row-bottom {
        display: flex;
        justify-content: space-between;
        align-items: center;
        font-size: 0.85rem;
        color: #9fb3c8;
    }

    .badge {
        font-size: 0.75rem;
        padding: 0 0.35rem;
        border-radius: 8px;
    }

    .held-badge {
        background: #2e7d32;
        color: #eafff3;
    }

    .traded-badge {
        background: #f9a825;
        color: #33280a;
    }
</style>