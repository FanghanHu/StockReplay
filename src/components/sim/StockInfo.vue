<template>
    <div class="info-panel" v-if="stock">
        <div class="title">
            <h2>{{ stock.ticker }}</h2>
            <span class="price" v-if="currentPrice !== null">${{ currentPrice.toFixed(2) }}</span>
        </div>
        <dl>
            <dt>Open</dt>
            <dd v-if="bar">{{ bar.open.toFixed(2) }}</dd>
            <dd v-else>—</dd>
            <dt>High</dt>
            <dd v-if="bar">{{ bar.high.toFixed(2) }}</dd>
            <dd v-else>—</dd>
            <dt>Low</dt>
            <dd v-if="bar">{{ bar.low.toFixed(2) }}</dd>
            <dd v-else>—</dd>
            <dt>Volume</dt>
            <dd v-if="bar">{{ bar.volume.toLocaleString() }}</dd>
            <dd v-else>—</dd>
            <dt>Position</dt>
            <dd v-if="position">{{ position.shares }} shares @ avg ${{ position.avgCost.toFixed(2) }}</dd>
            <dd v-else>none</dd>
            <dt>Unrealized P/L</dt>
            <dd v-if="position && currentPrice !== null" :class="unrealized >= 0 ? 'up' : 'down'">
                {{ unrealized >= 0 ? '+' : '' }}${{ unrealized.toFixed(2) }}
            </dd>
            <dd v-else>—</dd>
            <dt>Realized P/L</dt>
            <dd v-if="position" :class="position.realized >= 0 ? 'up' : 'down'">
                {{ position.realized >= 0 ? '+' : '' }}${{ position.realized.toFixed(2) }}
            </dd>
            <dd v-else>—</dd>
        </dl>
    </div>
</template>

<script setup lang="ts">
    import { computed } from 'vue'
    import { sim } from './store'

    const props = defineProps<{
        stockTicker: string
    }>()

    const stock = computed(() => sim.stocks.find((s) => s.ticker === props.stockTicker) ?? null)

    const bar = computed(() => {
        void sim.version
        const s = stock.value
        if (!s || !sim.engine) return null
        const i = sim.engine.timeline.stocks.get(s.ticker)?.indices[sim.engine.tickIndex] ?? -1
        if (i < 0) return null
        return { open: s.open[i], high: s.high[i], low: s.low[i], volume: s.volume[i] }
    })

    const currentPrice = computed(() => {
        void sim.version
        const s = stock.value
        if (!s || !sim.engine) return null
        const i = sim.engine.timeline.stocks.get(s.ticker)?.indices[sim.engine.tickIndex] ?? -1
        return i >= 0 ? s.close[i] : null
    })

    const position = computed(() => {
        void sim.version
        return sim.engine?.positions.get(props.stockTicker) ?? null
    })

    const unrealized = computed(() => {
        const p = position.value
        const price = currentPrice.value
        if (!p || price === null) return 0
        return (price - p.avgCost) * p.shares
    })
</script>

<style scoped>
    .info-panel {
        border: 1px solid #2c4a6e;
        border-radius: 6px;
        padding: 0.6rem 0.8rem;
        background: #10233c;
        color: #e0e6f0;
    }

    .title {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        margin-bottom: 0.4rem;
    }

    .title h2 {
        font-size: 1.2rem;
    }

    .price {
        font-size: 1.1rem;
        font-weight: 600;
    }

    dl {
        display: grid;
        grid-template-columns: auto 1fr;
        gap: 0.15rem 0.8rem;
        font-size: 0.9rem;
    }

    dt {
        color: #9fb3c8;
    }

    dd {
        margin: 0;
        text-align: right;
    }

    .up {
        color: #4dd0a5;
    }

    .down {
        color: #ff8a80;
    }
</style>