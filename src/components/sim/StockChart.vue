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
        const opens = Array.from(stock.open.slice(start, end + 1))
        const volumes = Array.from(stock.volume.slice(start, end + 1))
        const lows = Array.from(stock.low.slice(start, end + 1))
        const highs = Array.from(stock.high.slice(start, end + 1))

        const xLabels = times.map((t) => new Date(t).toISOString().slice(0, 16).replace('T', ' '))
        const fmtMoney = (v: number) => `$${v.toFixed(2)}`
        const fmtVolume = (v: number) => v.toLocaleString('en-US')

        // Data rows as [time, value] pairs so the time axis spaces bars by real
        // elapsed time: gaps (weekends, holidays, missing data) appear as gaps.
        const closePoints = times.map((t, i) => [t, closes[i]])
        const volumePoints = times.map((t, i) => [t, volumes[i]])
        const rangePoints = times.map((t, i) => [t, lows[i], highs[i]])

        const tradePoints = trades
            .filter((tr) => tr.tick >= start && tr.tick <= end)
            .map((tr) => {
                const i = tr.tick - start
                return {
                    value: [times[i], tr.price],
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
                    value: [t, closes[i]],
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
                trigger: 'axis',
                axisPointer: { type: 'cross' },
                confine: true,
                formatter: (params: unknown) => {
                    const list = params as Array<{
                        seriesName?: string
                        dataIndex?: number
                        data?: { tr?: Trade; e?: StockEvent }
                    }>
                    if (!Array.isArray(list) || list.length === 0) return ''

                    // Trade/event marker tooltips take priority when hovering a dot.
                    for (const p of list) {
                        if (p.data?.tr) {
                            const tr = p.data.tr
                            const note = tr.note ? `<br/>Note: ${tr.note}` : ''
                            return `<b>${tr.side === 'buy' ? 'BUY' : 'SELL'} ${tr.shares} ${tr.ticker}</b><br/>Price: ${fmtMoney(tr.price)}${note}`
                        }
                        if (p.data?.e) {
                            const e = p.data.e
                            const links = e.links.map((l) => `<a href="${l}" target="_blank" rel="noopener">link</a>`).join(' ')
                            return `<b>${e.title}</b><br/>${e.summary}<br/><small>${links}</small>`
                        }
                    }

                    // Otherwise show the OHLCV data for the hovered bar.
                    const i = list.find((p) => p.dataIndex !== undefined)?.dataIndex
                    if (i === undefined || i < 0 || i >= times.length) return ''
                    const change = i > 0 ? closes[i] - closes[i - 1] : 0
                    const changePct = i > 0 && closes[i - 1] ? (change / closes[i - 1]) * 100 : 0
                    const changeColor = change >= 0 ? '#2e7d32' : '#c62828'
                    const rows: string[] = [
                        `<b>${xLabels[i]} UTC</b>`,
                        `Open: ${fmtMoney(opens[i])}`,
                        `High: ${fmtMoney(highs[i])}`,
                        `Low: ${fmtMoney(lows[i])}`,
                        `Close: ${fmtMoney(closes[i])} <span style="color:${changeColor}">(${change >= 0 ? '+' : ''}${change.toFixed(2)}, ${change >= 0 ? '+' : ''}${changePct.toFixed(2)}%)</span>`,
                        `Volume: ${fmtVolume(volumes[i])}`,
                    ]
                    const localTrades = trades.filter((tr) => tr.tick - start === i)
                    for (const tr of localTrades) {
                        rows.push(`<span style="color:${tr.side === 'buy' ? '#2e7d32' : '#c62828'}"><b>${tr.side === 'buy' ? 'BUY' : 'SELL'} ${tr.shares}</b> @ ${fmtMoney(tr.price)}${tr.note ? ` — ${tr.note}` : ''}</span>`)
                    }
                    const localEvents = events.filter((e) => {
                        const et = Date.parse(e.time)
                        const j = times.findIndex((x) => x >= et)
                        return j === i
                    })
                    for (const e of localEvents) {
                        rows.push(`<span style="color:#ef6c00"><b>Event:</b> ${e.title}</span>`)
                    }
                    return rows.join('<br/>')
                },
            },
            xAxis: [
                { type: 'time', gridIndex: 0, axisLabel: { show: false }, min: times[0], max: times[times.length - 1] },
                { type: 'time', gridIndex: 1, min: times[0], max: times[times.length - 1] },
            ],
            yAxis: [
                { type: 'value', scale: true, gridIndex: 0 },
                { type: 'value', gridIndex: 1, axisLabel: { show: false }, splitLine: { show: false } },
            ],
            series: [
                {
                    name: 'Close',
                    type: 'line',
                    data: closePoints,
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
                    data: rangePoints,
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
                    data: volumePoints,
                    xAxisIndex: 1,
                    yAxisIndex: 1,
                    itemStyle: { color: '#b0bec5' },
                    barMaxWidth: 8,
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