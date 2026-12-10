<template>
    <div class="date-picker" ref="root">
        <button type="button" class="dp-display" :class="{ open }" @click="toggle">
            <span class="dp-label">{{ label }}</span>
            <span class="dp-caret">▾</span>
        </button>
        <div v-if="open" class="dp-panel">
            <div class="dp-head">
                <button type="button" class="dp-nav" @click="shiftYear(-1)">«</button>
                <button type="button" class="dp-nav" @click="shiftMonth(-1)">‹</button>
                <span class="dp-month">{{ monthLabel }}</span>
                <button type="button" class="dp-nav" @click="shiftMonth(1)">›</button>
                <button type="button" class="dp-nav" @click="shiftYear(1)">»</button>
            </div>
            <div class="dp-grid dp-weekdays">
                <span v-for="d in weekDays" :key="d">{{ d }}</span>
            </div>
            <div class="dp-grid">
                <button v-for="cell in cells" :key="cell.key" type="button" class="dp-day"
                    :class="{ muted: !cell.inMonth, selected: cell.isSelected, today: cell.isToday, 'in-range': cell.inRange }"
                    :disabled="cell.disabled" @click="pick(cell)">
                    {{ cell.day }}
                </button>
            </div>
            <div class="dp-foot">
                <button type="button" @click="goToday">Today</button>
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
    import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

    const props = defineProps<{
        /** Selected date as yyyy-mm-dd (UTC), or null when nothing is picked yet. */
        modelValue: string | null
        /** Inclusive lower bound, yyyy-mm-dd. */
        min?: string
        /** Inclusive upper bound, yyyy-mm-dd. */
        max?: string
        label?: string
    }>()

    const emit = defineEmits<{ (e: 'update:modelValue', value: string): void }>()

    const weekDays = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

    const open = ref(false)
    const root = ref<HTMLElement | null>(null)
    /** First day of the month being viewed, as {year, monthIndex}. */
    const view = ref<{ year: number; month: number }>(initialView())

    function initialView(): { year: number; month: number } {
        const base = props.modelValue ? new Date(`${props.modelValue}T00:00:00Z`) : new Date()
        return { year: base.getUTCFullYear(), month: base.getUTCMonth() }
    }

    const monthLabel = computed(() => `${monthNames[view.value.month]} ${view.value.year}`)

    const label = computed(() => {
        if (!props.modelValue) return 'Pick a date'
        const d = new Date(`${props.modelValue}T00:00:00Z`)
        return `${monthNames[d.getUTCMonth()].slice(0, 3)} ${d.getUTCDate()}, ${d.getUTCFullYear()}`
    })

    interface DayCell {
        key: string
        day: number
        inMonth: boolean
        iso: string
        isSelected: boolean
        isToday: boolean
        inRange: boolean
        disabled: boolean
    }

    const cells = computed<DayCell[]>(() => {
        const { year, month } = view.value
        const first = new Date(Date.UTC(year, month, 1))
        const startOffset = first.getUTCDay()
        const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
        const todayIso = new Date().toISOString().slice(0, 10)
        const out: DayCell[] = []
        // Leading days from the previous month.
        const prevDays = new Date(Date.UTC(year, month, 0)).getUTCDate()
        for (let i = startOffset - 1; i >= 0; i--) {
            const day = prevDays - i
            out.push(buildCell(year, month - 1, day, todayIso))
        }
        for (let day = 1; day <= daysInMonth; day++) {
            out.push(buildCell(year, month, day, todayIso))
        }
        // Trailing days to fill the last week.
        let day = 1
        while (out.length % 7 !== 0) {
            out.push(buildCell(year, month + 1, day++, todayIso))
        }
        return out
    })

    function buildCell(year: number, month: number, day: number, todayIso: string): DayCell {
        const d = new Date(Date.UTC(year, month, day))
        const iso = d.toISOString().slice(0, 10)
        const disabled = (!!props.min && iso < props.min) || (!!props.max && iso > props.max)
        return {
            key: iso,
            day: d.getUTCDate(),
            inMonth: d.getUTCMonth() === ((month % 12) + 12) % 12,
            iso,
            isSelected: props.modelValue === iso,
            isToday: iso === todayIso,
            inRange: false,
            disabled,
        }
    }

    function toggle(): void {
        open.value = !open.value
        if (open.value) view.value = initialView()
    }

    function shiftMonth(delta: number): void {
        const d = new Date(Date.UTC(view.value.year, view.value.month + delta, 1))
        view.value = { year: d.getUTCFullYear(), month: d.getUTCMonth() }
    }

    function shiftYear(delta: number): void {
        view.value = { year: view.value.year + delta, month: view.value.month }
    }

    function goToday(): void {
        const iso = new Date().toISOString().slice(0, 10)
        if (props.min && iso < props.min) return
        if (props.max && iso > props.max) return
        emit('update:modelValue', iso)
        view.value = initialViewFromIso(iso)
        open.value = false
    }

    function initialViewFromIso(iso: string): { year: number; month: number } {
        const d = new Date(`${iso}T00:00:00Z`)
        return { year: d.getUTCFullYear(), month: d.getUTCMonth() }
    }

    function pick(cell: DayCell): void {
        if (cell.disabled) return
        emit('update:modelValue', cell.iso)
        open.value = false
    }

    function onDocumentClick(e: MouseEvent): void {
        if (open.value && root.value && !root.value.contains(e.target as Node)) {
            open.value = false
        }
    }

    onMounted(() => document.addEventListener('mousedown', onDocumentClick))
    onBeforeUnmount(() => document.removeEventListener('mousedown', onDocumentClick))
</script>

<style scoped>
    .date-picker {
        position: relative;
        display: inline-block;
    }

    .dp-display {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        padding: 0.45rem 0.8rem;
        border: 1px solid #3d5a80;
        border-radius: 6px;
        background: #1b263b;
        color: #e0e6f0;
        font-size: 0.95rem;
        cursor: pointer;
        min-width: 150px;
        justify-content: space-between;
    }

    .dp-display.open {
        border-color: #f0af44;
    }

    .dp-caret {
        opacity: 0.7;
        font-size: 0.8rem;
    }

    .dp-panel {
        position: absolute;
        top: calc(100% + 6px);
        left: 0;
        z-index: 60;
        background: #1b263b;
        border: 1px solid #3d5a80;
        border-radius: 8px;
        padding: 0.6rem;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
        width: 264px;
    }

    .dp-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 0.4rem;
    }

    .dp-month {
        font-weight: 700;
        color: #e0e6f0;
    }

    .dp-nav {
        border: none;
        background: none;
        color: #9fb3c8;
        cursor: pointer;
        font-size: 1rem;
        padding: 0.1rem 0.4rem;
        border-radius: 4px;
    }

    .dp-nav:hover {
        background: #243b53;
        color: #fff;
    }

    .dp-grid {
        display: grid;
        grid-template-columns: repeat(7, 1fr);
        gap: 2px;
    }

    .dp-weekdays span {
        text-align: center;
        font-size: 0.7rem;
        color: #7a8ca3;
        padding: 0.15rem 0;
    }

    .dp-day {
        border: none;
        background: none;
        color: #d5e0ec;
        font-size: 0.82rem;
        padding: 0.32rem 0;
        border-radius: 4px;
        cursor: pointer;
    }

    .dp-day:hover:not(:disabled) {
        background: #243b53;
    }

    .dp-day.muted {
        color: #4a5b70;
    }

    .dp-day:disabled {
        color: #33415c;
        cursor: not-allowed;
    }

    .dp-day.today {
        outline: 1px solid #f0af44;
    }

    .dp-day.selected {
        background: #f0af44;
        color: #10233c;
        font-weight: 700;
    }

    .dp-foot {
        margin-top: 0.4rem;
        text-align: right;
    }

    .dp-foot button {
        border: 1px solid #3d5a80;
        background: #243b53;
        color: #e0e6f0;
        border-radius: 4px;
        padding: 0.2rem 0.6rem;
        font-size: 0.78rem;
        cursor: pointer;
    }
</style>