<template>
    <div class="status-bar">
        <div class="left">
            <span class="datetime">{{ dateTimeLabel }}</span>
            <span class="worth" :title="'Your net worth'">
                You: <b>{{ money(netWorth) }}</b>
            </span>
            <span v-for="hold in holdRows" :key="hold.ticker" class="worth hold"
                :title="`Just hold ${hold.ticker}: bought with all cash at the first available price`">
                Hold {{ hold.ticker }}: <b :class="hold.delta >= 0 ? 'up' : 'down'">{{ money(hold.worth) }}</b>
            </span>
            <span v-if="randomTrader" class="worth random"
                title="Fake player making one random trade every 1-100 ticks">
                Random: <b :class="randomTrader >= 10000 ? 'up' : 'down'">{{ money(randomTrader) }}</b>
            </span>
        </div>
        <div class="right">
            <button type="button" class="restart" @click="$emit('restart')">Restart</button>
            <button type="button" @click="$emit('toggle-pause')">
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
    import { computed } from 'vue'
    import { sim } from './store'
    import { formatDateTime, formatMoney as money } from '../../lib/format'

    const props = defineProps<{
        speed: number
        paused: boolean
        randomTrader: number | null
    }>()

    defineEmits<{
        (e: 'restart'): void
        (e: 'toggle-pause'): void
        (e: 'update:speed', value: number): void
    }>()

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
        return sim.stocks
            .map((s) => ({ ticker: s.ticker, worth: sim.engine!.justHoldNetWorth(s.ticker) }))
            .filter((r): r is { ticker: string; worth: number } => r.worth !== null)
            .map((r) => ({ ...r, delta: r.worth - 10000 }))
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
        opacity: 0.85;
        font-size: 0.9rem;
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