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
            const cursor = engine.tickIndex
            const price = cursor >= 0 ? stock.close[cursor] : null
            const prevClose = cursor > 0 ? stock.close[cursor - 1] : price
            const changePct = price !== null && prevClose ? ((price - prevClose) / prevClose) * 100 : 0
            const from = Math.max(0, cursor - 23)
            const spark = cursor >= 0 ? Array.from(stock.close.slice(from, cursor + 1)) : []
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
        border: 1px solid #ddd;
        border-radius: 6px;
        overflow: hidden;
        height: 100%;
    }

    .list-header {
        padding: 0.4rem 0.6rem;
        background: #f5f5f5;
        font-weight: 600;
        border-bottom: 1px solid #ddd;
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
        border-bottom: 1px solid #eee;
        background: white;
        cursor: pointer;
    }

    .row.held {
        background: #e8f5e9;
    }

    .row.traded {
        background: #fff8e1;
    }

    .row.selected {
        outline: 2px solid #1565c0;
        outline-offset: -2px;
    }

    .row-top {
        display: flex;
        justify-content: space-between;
        font-weight: 600;
    }

    .up {
        color: #2e7d32;
    }

    .down {
        color: #c62828;
    }

    .row-bottom {
        display: flex;
        justify-content: space-between;
        align-items: center;
        font-size: 0.85rem;
        color: #444;
    }

    .badge {
        font-size: 0.75rem;
        padding: 0 0.35rem;
        border-radius: 8px;
    }

    .held-badge {
        background: #2e7d32;
        color: white;
    }

    .traded-badge {
        background: #f9a825;
        color: #333;
    }
</style>