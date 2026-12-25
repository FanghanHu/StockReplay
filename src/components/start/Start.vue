<template>
    <div class="start">
        <div class="hero">
            <h1 class="title">STOCK<span class="accent">REPLAY</span></h1>
            <p class="tagline">
                Replay real market history. Pick your stocks and era, trade the tape, and race
                the <b>Just Hold</b> baseline and the <b>Random Trader</b> bot.
            </p>
        </div>

        <div class="panel">
            <section class="block">
                <h2 class="block-title">1 · Choose your era</h2>
                <div class="dates">
                    <div class="date-row">
                        <div class="date-field">
                            <span class="date-label">From</span>
                            <DatePicker v-model="fromDate" :min="minDate" :max="maxDate" />
                        </div>
                        <span class="arrow">→</span>
                        <div class="date-field">
                            <span class="date-label">To</span>
                            <DatePicker v-model="toDate" :min="minDate" :max="maxDate" />
                        </div>
                    </div>
                    <div class="presets">
                        <button v-for="p in presets" :key="p.label" type="button" class="preset"
                            :class="{ active: isActivePreset(p) }" @click="applyPreset(p)">
                            {{ p.label }}
                        </button>
                    </div>
                </div>
            </section>

            <section class="block">
                <div class="stocks-header">
                    <h2 class="block-title">2 · Draft your portfolio</h2>
                    <div class="stocks-actions">
                        <input class="search" type="search" v-model="filter" placeholder="Filter tickers..." />
                        <button type="button" class="ghost" @click="randomPick">🎲 Random 5</button>
                        <button type="button" class="ghost" @click="selectAllVisible">All shown</button>
                        <button type="button" class="ghost" @click="clearSelection">Clear</button>
                    </div>
                </div>
                <div class="selected-row" v-if="selected.size > 0">
                    <span v-for="t in sortedSelected" :key="t" class="picked-chip">
                        {{ t }}
                        <button type="button" @click="toggle(t)">✕</button>
                    </span>
                </div>
                <div class="stocks-grid">
                    <button v-for="ticker in visibleTickers" :key="ticker" type="button" class="stock-chip"
                        :class="{ selected: selected.has(ticker) }" @click="toggle(ticker)">
                        {{ ticker }}
                    </button>
                </div>
                <p class="hint">{{ selected.size }} selected · {{ allTickers.length }} available</p>
            </section>

            <p v-if="error" class="error">{{ error }}</p>

            <button type="button" class="start-btn" :disabled="!canStart || sim.loading" @click="onStart">
                <span v-if="sim.loading" class="spinner"></span>
                {{ sim.loading ? 'Loading market data...' : '▶ START SIMULATION' }}
            </button>
            <p v-if="sim.loading && sim.loadProgress" class="hint">
                Loading {{ sim.loadProgress.ticker }} ({{ sim.loadProgress.loaded }}/{{ sim.loadProgress.total }})
            </p>
            <p v-if="sim.loadError" class="error">{{ sim.loadError }}</p>
        </div>
    </div>
</template>

<script setup lang="ts">
    import { computed, onMounted, ref, watch } from 'vue'
    import { sim, startSimulation, tickerList } from '../sim/store'
    import { getDraftTickers, setDraftTickers } from '../../lib/preferences'
    import { toInputDate } from '../../lib/format'
    import DatePicker from './DatePicker.vue'

    const emit = defineEmits<{ (e: 'started'): void }>()

    const allTickers = tickerList()
    const filter = ref('')
    const selected = ref(new Set<string>())
    const fromDate = ref<string | null>(null)
    const toDate = ref<string | null>(null)
    const error = ref<string | null>(null)

    // Data starts in the 1970s-90s depending on the stock; 1990 covers all of it.
    const minDate = '1990-01-01'
    const maxDate = toInputDate(Date.now())

    interface Preset {
        label: string
        from: string
        to: string
    }

    const presets: Preset[] = [
        { label: 'Last 30 days', from: daysAgo(30), to: maxDate },
        { label: 'Last 6 months', from: daysAgo(182), to: maxDate },
        { label: 'Last year', from: daysAgo(365), to: maxDate },
        { label: 'Last 3 years', from: daysAgo(365 * 3), to: maxDate },
        { label: 'All history', from: minDate, to: maxDate },
    ]

    function daysAgo(n: number): string {
        return toInputDate(Date.now() - n * 24 * 3600 * 1000)
    }

    function isActivePreset(p: Preset): boolean {
        return fromDate.value === p.from && toDate.value === p.to
    }

    function applyPreset(p: Preset): void {
        fromDate.value = p.from
        toDate.value = p.to
    }

    const visibleTickers = computed(() => {
        const f = filter.value.trim().toUpperCase()
        return f ? allTickers.filter((t) => t.includes(f)) : allTickers
    })

    const sortedSelected = computed(() => Array.from(selected.value).sort())

    const canStart = computed(() => selected.value.size > 0 && !!fromDate.value && !!toDate.value)

    function toggle(ticker: string): void {
        const next = new Set(selected.value)
        if (next.has(ticker)) next.delete(ticker)
        else next.add(ticker)
        selected.value = next
    }

    function clearSelection(): void {
        selected.value = new Set()
    }

    function selectAllVisible(): void {
        const next = new Set(selected.value)
        for (const t of visibleTickers.value) next.add(t)
        selected.value = next
    }

    /** Picks 5 random tickers, replacing the current selection. */
    function randomPick(): void {
        const pool = [...allTickers]
        const picks = new Set<string>()
        while (picks.size < 5 && pool.length > 0) {
            const i = Math.floor(Math.random() * pool.length)
            picks.add(pool[i])
            pool.splice(i, 1)
        }
        selected.value = picks
    }

    onMounted(() => {
        // Restore the last drafted portfolio; only draw a random draft when the
        // player has no saved selection (first visit, or after clearing).
        const saved = new Set(getDraftTickers().filter((t) => allTickers.includes(t)))
        if (saved.size > 0) {
            selected.value = saved
        } else {
            randomPick()
        }
        applyPreset(presets[2])
    })

    // Persist the draft whenever it changes so a restart or refresh keeps it.
    watch(selected, (next) => {
        setDraftTickers(Array.from(next))
    })

    function onStart(): void {
        error.value = null
        if (!fromDate.value || !toDate.value) return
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
        min-height: 100vh;
        padding: 2.5rem 1rem 3rem;
        background:
            radial-gradient(1200px 500px at 50% -10%, rgba(38, 166, 154, 0.18), transparent 60%),
            radial-gradient(900px 400px at 90% 110%, rgba(240, 175, 68, 0.12), transparent 60%),
            linear-gradient(180deg, #0b1c2c 0%, #102a43 100%);
        color: #e0e6f0;
        text-align: left;
    }

    .hero {
        max-width: 900px;
        margin: 0 auto 1.5rem;
        text-align: center;
    }

    .title {
        font-size: 3rem;
        letter-spacing: 0.12em;
        font-weight: 800;
        margin: 0;
        text-shadow: 0 0 24px rgba(38, 166, 154, 0.35);
    }

    .accent {
        color: #26a69a;
    }

    .tagline {
        margin: 0.6rem auto 0;
        max-width: 640px;
        color: #9fb3c8;
    }

    .panel {
        max-width: 900px;
        margin: 0 auto;
        background: rgba(16, 35, 60, 0.75);
        border: 1px solid #2c4a6e;
        border-radius: 12px;
        padding: 1.5rem;
        display: flex;
        flex-direction: column;
        gap: 1.5rem;
        box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35);
    }

    .block-title {
        font-size: 1rem;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        color: #f0af44;
        margin: 0 0 0.7rem;
    }

    .dates {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        gap: 0.7rem;
    }

    .date-row {
        display: flex;
        align-items: end;
        gap: 0.8rem;
        flex-wrap: wrap;
    }

    .date-field {
        display: flex;
        flex-direction: column;
        gap: 0.3rem;
    }

    .date-label {
        font-size: 0.8rem;
        color: #9fb3c8;
        text-transform: uppercase;
        letter-spacing: 0.06em;
    }

    .arrow {
        color: #f0af44;
        font-size: 1.2rem;
        padding-bottom: 0.5rem;
    }

    .presets {
        display: flex;
        gap: 0.4rem;
        flex-wrap: wrap;
    }

    .preset {
        border: 1px solid #3d5a80;
        background: #1b263b;
        color: #c9d6e4;
        border-radius: 999px;
        padding: 0.3rem 0.8rem;
        font-size: 0.8rem;
        cursor: pointer;
    }

    .preset:hover {
        border-color: #f0af44;
    }

    .preset.active {
        background: #f0af44;
        border-color: #f0af44;
        color: #10233c;
        font-weight: 700;
    }

    .stocks-header {
        display: flex;
        gap: 0.75rem;
        align-items: center;
        flex-wrap: wrap;
        margin-bottom: 0.6rem;
    }

    .stocks-header .block-title {
        margin: 0;
        margin-right: auto;
    }

    .stocks-actions {
        display: flex;
        gap: 0.4rem;
        align-items: center;
        flex-wrap: wrap;
    }

    .search {
        padding: 0.35rem 0.6rem;
        border-radius: 6px;
        border: 1px solid #3d5a80;
        background: #1b263b;
        color: #e0e6f0;
    }

    .ghost {
        border: 1px solid #3d5a80;
        background: #1b263b;
        color: #c9d6e4;
        border-radius: 6px;
        padding: 0.35rem 0.7rem;
        font-size: 0.82rem;
        cursor: pointer;
    }

    .ghost:hover {
        border-color: #f0af44;
        color: #fff;
    }

    .selected-row {
        display: flex;
        gap: 0.4rem;
        flex-wrap: wrap;
        margin-bottom: 0.6rem;
    }

    .picked-chip {
        display: inline-flex;
        align-items: center;
        gap: 0.4rem;
        background: #26a69a;
        color: #06222b;
        font-weight: 700;
        border-radius: 999px;
        padding: 0.25rem 0.3rem 0.25rem 0.7rem;
        font-size: 0.85rem;
    }

    .picked-chip button {
        border: none;
        background: rgba(0, 0, 0, 0.2);
        color: inherit;
        border-radius: 50%;
        width: 1.1rem;
        height: 1.1rem;
        line-height: 1;
        cursor: pointer;
        font-size: 0.65rem;
    }

    .stocks-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
        gap: 0.35rem;
        max-height: 240px;
        overflow-y: auto;
        border: 1px solid #2c4a6e;
        border-radius: 8px;
        padding: 0.6rem;
        background: rgba(11, 28, 44, 0.6);
    }

    .stock-chip {
        border: 1px solid #3d5a80;
        background: #1b263b;
        color: #c9d6e4;
        border-radius: 6px;
        padding: 0.35rem 0.2rem;
        font-size: 0.82rem;
        cursor: pointer;
        transition: transform 0.05s ease;
    }

    .stock-chip:hover {
        border-color: #f0af44;
    }

    .stock-chip:active {
        transform: scale(0.96);
    }

    .stock-chip.selected {
        background: #26a69a;
        border-color: #26a69a;
        color: #06222b;
        font-weight: 700;
    }

    .hint {
        color: #7a8ca3;
        font-size: 0.85rem;
        margin: 0.5rem 0 0;
    }

    .error {
        color: #ff8a80;
        margin: 0;
    }

    .start-btn {
        align-self: center;
        display: inline-flex;
        align-items: center;
        gap: 0.6rem;
        padding: 0.8rem 2.2rem;
        font-size: 1.1rem;
        font-weight: 800;
        letter-spacing: 0.08em;
        border-radius: 8px;
        border: none;
        background: linear-gradient(180deg, #2fbfa8, #1f8d7d);
        color: #04211c;
        cursor: pointer;
        box-shadow: 0 6px 18px rgba(38, 166, 154, 0.35);
    }

    .start-btn:hover:not(:disabled) {
        filter: brightness(1.08);
    }

    .start-btn:disabled {
        opacity: 0.5;
        cursor: not-allowed;
        box-shadow: none;
    }

    .spinner {
        width: 1rem;
        height: 1rem;
        border: 2px solid rgba(4, 33, 28, 0.3);
        border-top-color: #04211c;
        border-radius: 50%;
        animation: spin 0.8s linear infinite;
    }

    @keyframes spin {
        to {
            transform: rotate(360deg);
        }
    }
</style>