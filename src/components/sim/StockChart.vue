<template>
    <div class="chart-wrap">
        <div class="range-buttons">
            <button v-for="r in CHART_RANGES" :key="r.key" type="button" :class="{ active: r.key === modelValue }"
                @click="$emit('update:modelValue', r.key)">{{ r.label }}</button>
        </div>
        <div ref="el" class="chart"></div>
    </div>
</template>

<script setup lang="ts">
    import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
    import * as echarts from 'echarts'
    import type { LoadedStock } from '../../lib/dataLoader'
    import type { StockEvent, Trade } from '../../lib/types'
    import { CHART_RANGES, type ChartRange } from './store'

    const props = defineProps<{
        stock: LoadedStock
        /** Selected chart time-window range. */
        modelValue: ChartRange
        /** Index into stock.times of the current simulation tick. */
        cursor: number
        /** Length of the rendered window in bars (from the end of the data up to the cursor). */
        windowSize: number
        trades: Trade[]
        events: StockEvent[]
    }>()

    defineEmits<{ (e: 'update:modelValue', range: ChartRange): void }>()

    const el = ref<HTMLDivElement | null>(null)
    let chart: echarts.ECharts | null = null

    function buildOption(): echarts.EChartsCoreOption {
        const { stock, cursor, windowSize, trades, events } = props
        const end = Math.min(cursor, stock.times.length - 1)
        const start = Math.max(0, end - windowSize + 1)
        const times = Array.from(stock.times.slice(start, end + 1))
        const closes = Array.from(stock.close.slice(start, end + 1))
        const volumes = Array.from(stock.volume.slice(start, end + 1))
        const low = Array.from(stock.low.slice(start, end + 1))
        const high = Array.from(stock.high.slice(start, end + 1))

        const xLabels = times.map((t) => new Date(t).toISOString().slice(0, 16).replace('T', ' '))

        const tradePoints = trades
            .filter((tr) => tr.tick >= start && tr.tick <= end)
            .map((tr) => {
                const i = tr.tick - start
                return {
                    value: [xLabels[i], tr.price],
                    itemStyle: { color: tr.side === 'buy' ? '#2e7d32' : '#c62828' },
                    symbolSize: 10,
                    tr,
                }
            })

        const eventPoints = events
            .map((e) => ({ e, t: Date.parse(e.time) }))
            .filter(({ t }) => t >= times[0] && t <= times[times.length - 1])
            .map(({ e, t }) => {
                let i = times.findIndex((x) => x >= t)
                if (i < 0) i = times.length - 1
                return {
                    value: [xLabels[i], closes[i]],
                    itemStyle: { color: '#ef6c00' },
                    symbolSize: 9,
                    e,
                }
            })

        return {
            animation: false,
            grid: [
                { left: 56, right: 16, top: 12, height: '62%' },
                { left: 56, right: 16, top: '78%', height: '16%' },
            ],
            tooltip: {
                trigger: 'item',
                formatter: (params: unknown) => {
                    const p = params as { data?: { tr?: Trade; e?: StockEvent; value: [string, number] } }
                    if (p.data?.tr) {
                        const tr = p.data.tr
                        const note = tr.note ? `<br/>Note: ${tr.note}` : ''
                        return `<b>${tr.side === 'buy' ? 'BUY' : 'SELL'} ${tr.shares} ${tr.ticker}</b><br/>Price: $${tr.price.toFixed(2)}${note}`
                    }
                    if (p.data?.e) {
                        const e = p.data.e
                        const links = e.links.map((l) => `<a href="${l}" target="_blank" rel="noopener">link</a>`).join(' ')
                        return `<b>${e.title}</b><br/>${e.summary}<br/><small>${links}</small>`
                    }
                    return ''
                },
            },
            xAxis: [
                { type: 'category', data: xLabels, gridIndex: 0, axisLabel: { show: false } },
                { type: 'category', data: xLabels, gridIndex: 1 },
            ],
            yAxis: [
                { type: 'value', scale: true, gridIndex: 0 },
                { type: 'value', gridIndex: 1, axisLabel: { show: false }, splitLine: { show: false } },
            ],
            series: [
                {
                    name: 'Close',
                    type: 'line',
                    data: closes,
                    showSymbol: false,
                    lineStyle: { width: 1.5, color: '#1565c0' },
                    xAxisIndex: 0,
                    yAxisIndex: 0,
                },
                {
                    name: 'Range',
                    type: 'custom',
                    renderItem: (params: any, api: any) => {
                        const x = api.coord([api.value(0), 0])[0]
                        const lowY = api.coord([api.value(0), api.value(1)])[1]
                        const highY = api.coord([api.value(0), api.value(2)])[1]
                        return {
                            type: 'line',
                            shape: { x1: x, y1: lowY, x2: x, y2: highY },
                            style: { stroke: '#90a4ae', lineWidth: 1 },
                        }
                    },
                    encode: { x: 0, y: [1, 2] },
                    data: times.map((_, i) => [i, low[i], high[i]]),
                    xAxisIndex: 0,
                    yAxisIndex: 0,
                    silent: true,
                },
                {
                    name: 'Trades',
                    type: 'scatter',
                    data: tradePoints,
                    xAxisIndex: 0,
                    yAxisIndex: 0,
                    z: 10,
                },
                {
                    name: 'Events',
                    type: 'scatter',
                    data: eventPoints,
                    xAxisIndex: 0,
                    yAxisIndex: 0,
                    symbol: 'diamond',
                    z: 11,
                },
                {
                    name: 'Volume',
                    type: 'bar',
                    data: volumes,
                    xAxisIndex: 1,
                    yAxisIndex: 1,
                    itemStyle: { color: '#b0bec5' },
                },
            ],
        }
    }

    function render(): void {
        if (!chart) return
        chart.setOption(buildOption(), { notMerge: true })
    }

    onMounted(() => {
        if (!el.value) return
        chart = echarts.init(el.value)
        render()
        window.addEventListener('resize', onResize)
    })

    function onResize(): void {
        chart?.resize()
    }

    // Trades and events can share a tick, so their lengths alone can miss an
    // update; include the latest trade tick and event time in the key.
    watch(
        () => [
            props.cursor,
            props.windowSize,
            props.trades.length,
            props.trades[props.trades.length - 1]?.tick ?? -1,
            props.events.length,
            props.events[props.events.length - 1]?.time ?? '',
        ],
        render
    )

    watch(
        () => props.stock,
        () => render()
    )

    onBeforeUnmount(() => {
        window.removeEventListener('resize', onResize)
        chart?.dispose()
        chart = null
    })
</script>

<style scoped>
    .chart-wrap {
        display: flex;
        flex-direction: column;
        gap: 0.3rem;
    }

    .range-buttons {
        display: flex;
        gap: 0.3rem;
        justify-content: flex-end;
    }

    .range-buttons button {
        padding: 0.2rem 0.8rem;
        font-size: 0.8rem;
        border: 1px solid #bbb;
        border-radius: 4px;
        background: #fafafa;
        cursor: pointer;
    }

    .range-buttons button.active {
        background: #1565c0;
        border-color: #1565c0;
        color: white;
        font-weight: 600;
    }

    .chart {
        width: 100%;
        height: 420px;
    }
</style>