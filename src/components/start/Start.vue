<template>
    <div class="start">
        <h1>Stock Replay</h1>
        <p class="tagline">
            Test your trading skills with real data. Pick stocks and a date range, replay the
            market, and see how you stack up against "just hold" and the random trader.
        </p>

        <div class="panel">
            <div class="row">
                <label>
                    From
                    <input type="date" v-model="fromDate" :min="minDate" :max="maxDate" />
                </label>
                <label>
                    To
                    <input type="date" v-model="toDate" :min="minDate" :max="maxDate" />
                </label>
            </div>

            <div class="row stocks-picker">
                <div class="stocks-header">
                    <h2>Stocks</h2>
                    <input class="search" type="search" v-model="filter" placeholder="Filter tickers..." />
                    <button type="button" @click="selectAllVisible">Select all shown</button>
                    <button type="button" @click="clearSelection">Clear</button>
                </div>
                <div class="stocks-grid">
                    <label v-for="ticker in visibleTickers" :key="ticker" class="stock-chip"
                        :class="{ selected: selected.has(ticker) }">
                        <input type="checkbox" :value="ticker" v-model="selected" />
                        {{ ticker }}
                    </label>
                </div>
                <p class="hint">{{ selected.size }} selected</p>
            </div>

            <p v-if="error" class="error">{{ error }}</p>

            <button type="button" class="start-btn" :disabled="!canStart || sim.loading" @click="onStart">
                {{ sim.loading ? 'Loading data...' : 'Start simulation' }}
            </button>
            <p v-if="sim.loading && sim.loadProgress" class="hint">
                Loading {{ sim.loadProgress.ticker }} ({{ sim.loadProgress.loaded }}/{{ sim.loadProgress.total }})
            </p>
            <p v-if="sim.loadError" class="error">{{ sim.loadError }}</p>
        </div>
    </div>
</template>

<script setup lang="ts">
    import { computed, ref } from 'vue'
    import { sim, startSimulation, tickerList } from '../sim/store'
    import { toInputDate } from '../../lib/format'

    const emit = defineEmits<{ (e: 'started'): void }>()

    const allTickers = tickerList()
    const filter = ref('')
    const selected = ref(new Set<string>(['SPY']))
    const fromDate = ref(toInputDate(Date.UTC(2024, 0, 1)))
    const toDate = ref('')
    const error = ref<string | null>(null)

    // Daily data reaches back decades; the upper bound is today.
    const minDate = '2015-01-01'
    const maxDate = toInputDate(Date.now())
    if (!toDate.value) toDate.value = maxDate

    const visibleTickers = computed(() => {
        const f = filter.value.trim().toUpperCase()
        return f ? allTickers.filter((t) => t.includes(f)) : allTickers
    })

    const canStart = computed(() => selected.value.size > 0 && !!fromDate.value && !!toDate.value)

    function clearSelection(): void {
        selected.value = new Set()
    }

    function selectAllVisible(): void {
        const next = new Set(selected.value)
        for (const t of visibleTickers.value) next.add(t)
        selected.value = next
    }

    function onStart(): void {
        error.value = null
        const from = Date.parse(`${fromDate.value}T00:00:00Z`)
        const to = Date.parse(`${toDate.value}T23:59:59Z`)
        if (Number.isNaN(from) || Number.isNaN(to) || from >= to) {
            error.value = 'The "from" date must be before the "to" date.'
            return
        }
        startSimulation(Array.from(selected.value), from, to).then(() => {
            if (sim.started) emit('started')
        })
    }
</script>

<style scoped>
    .start {
        max-width: 860px;
        margin: 0 auto;
        padding: 2rem 1rem;
        text-align: left;
    }

    .tagline {
        margin: 0.5rem 0 1.5rem;
        color: #555;
    }

    .panel {
        border: 1px solid #ddd;
        border-radius: 8px;
        padding: 1.25rem;
        display: flex;
        flex-direction: column;
        gap: 1.25rem;
    }

    .row {
        display: flex;
        gap: 1.5rem;
        align-items: end;
        flex-wrap: wrap;
    }

    .row label {
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
        font-weight: 600;
    }

    .stocks-header {
        display: flex;
        gap: 0.75rem;
        align-items: center;
        margin-bottom: 0.5rem;
        flex-wrap: wrap;
    }

    .stocks-header h2 {
        font-size: 1.1rem;
        margin-right: auto;
    }

    .search {
        padding: 0.3rem 0.5rem;
    }

    .stocks-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(90px, 1fr));
        gap: 0.4rem;
        max-height: 260px;
        overflow-y: auto;
        border: 1px solid #eee;
        border-radius: 6px;
        padding: 0.5rem;
    }

    .stock-chip {
        flex-direction: row !important;
        align-items: center;
        gap: 0.35rem !important;
        font-weight: 400 !important;
        padding: 0.2rem 0.4rem;
        border-radius: 4px;
        cursor: pointer;
    }

    .stock-chip.selected {
        background: #e8f2e8;
    }

    .hint {
        color: #666;
        font-size: 0.9rem;
    }

    .error {
        color: #b00020;
    }

    .start-btn {
        align-self: flex-start;
        padding: 0.6rem 1.4rem;
        font-size: 1rem;
        border-radius: 6px;
        border: 1px solid #2e7d32;
        background: #2e7d32;
        color: white;
        cursor: pointer;
    }

    .start-btn:disabled {
        opacity: 0.5;
        cursor: not-allowed;
    }
</style>