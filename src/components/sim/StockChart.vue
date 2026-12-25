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

        // Category axis: bars are evenly spaced by index, so weekends and
        // holidays do not create gaps in the chart.
        const closeLine = closes.slice()

        // Candle bodies span the previous close to the current close (not the
        // bar's open), colored by that same change; the first bar of the
        // window has no reference and stays neutral gray. Wicks still show
        // the bar's true high/low.
        const upColor = '#26a69a'
        const downColor = '#ef5350'
        const neutralColor = '#90a4ae'
        const candlePoints = times.map((t, i) => {
            const prevClose = i > 0 ? closes[i - 1] : null
            const color = prevClose === null ? neutralColor : closes[i] >= prevClose ? upColor : downColor
            const bodyBottom = prevClose === null ? Math.min(opens[i], closes[i]) : Math.min(prevClose, closes[i])
            const bodyTop = prevClose === null ? Math.max(opens[i], closes[i]) : Math.max(prevClose, closes[i])
            return {
                value: [bodyBottom, bodyTop, lows[i], highs[i]],
                itemStyle: { color, color0: color, borderColor: color, borderColor0: color },
            }
        })
        const volumePoints = times.map((t, i) => {
            const color = i === 0 ? neutralColor : closes[i] >= closes[i - 1] ? upColor : downColor
            return { value: volumes[i], itemStyle: { color } }
        })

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

        // Severity-based colors for event markers and pulse rings.
        const EVENT_COLORS: Record<string, string> = {
            low: '#64b5f6',       // blue — minor, informational
            medium: '#ffb74d',    // amber — moderate impact
            high: '#ef5350',      // red — significant move
            critical: '#e040fb',  // magenta — market-moving, rare
        }
        const EVENT_PULSE_COLORS: Record<string, string> = {
            low: 'rgba(100, 181, 246, 0.4)',
            medium: 'rgba(255, 183, 77, 0.4)',
            high: 'rgba(239, 83, 80, 0.4)',
            critical: 'rgba(224, 64, 251, 0.4)',
        }

        const eventPoints = events
            .map((e) => ({ e, t: Date.parse(e.time) }))
            .filter(({ t }) => t >= times[0] && t <= times[times.length - 1])
            .map(({ e, t }) => {
                let i = times.findIndex((x) => x >= t)
                if (i < 0) i = times.length - 1
                const color = EVENT_COLORS[e.importance] ?? '#ef6c00'
                return {
                    value: [xLabels[i], closes[i]],
                    itemStyle: { color },
                    symbolSize: 9,
                    e,
                }
            })

        const eventPulsePoints = eventPoints.map((p) => ({
            value: [...(p.value as [string, number])],
            itemStyle: { color: EVENT_PULSE_COLORS[(p.e as StockEvent).importance] ?? 'rgba(239, 108, 0, 0.4)' },
            e: p.e,
        }))

        return {
            animation: true,
            backgroundColor: 'transparent',
            textStyle: { color: '#c9d6e4' },
            grid: [
                { left: 56, right: 16, top: 12, height: '62%' },
                { left: 56, right: 16, top: '78%', height: '16%' },
            ],
            tooltip: {
                trigger: 'axis',
                axisPointer: { type: 'cross', label: { backgroundColor: '#243b53' } },
                confine: true,
                backgroundColor: '#16304f',
                borderColor: '#2c4a6e',
                textStyle: { color: '#e0e6f0' },
                extraCssText: 'max-width:320px;overflow-wrap:break-word;word-wrap:break-word;',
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
                            const evColor = EVENT_COLORS[e.importance] ?? '#ef6c00'
                            const impLabel = e.importance.charAt(0).toUpperCase() + e.importance.slice(1)
                            const dateStr = new Date(e.time).toISOString().slice(0, 10)
                            return [
                                `<div style="max-width:300px;word-wrap:break-word;overflow-wrap:break-word;white-space:normal;line-height:1.4">`,
                                `<div style="display:flex;align-items:center;gap:6px;margin-bottom:4px">`,
                                `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${evColor};flex-shrink:0"></span>`,
                                `<span style="font-size:0.7rem;color:${evColor};text-transform:uppercase;letter-spacing:0.5px">${impLabel}</span>`,
                                `<span style="font-size:0.7rem;color:#7a8fa6">${dateStr}</span>`,
                                `</div>`,
                                `<div style="font-weight:600;margin-bottom:4px">${e.title}</div>`,
                                `<div style="font-size:0.85rem;color:#b0bec5">${e.summary}</div>`,
                                `</div>`,
                            ].join('')
                        }
                    }

                    // Otherwise show the OHLCV data for the hovered bar.
                    const i = list.find((p) => p.dataIndex !== undefined)?.dataIndex
                    if (i === undefined || i < 0 || i >= times.length) return ''
                    const prevClose = i > 0 ? closes[i - 1] : null
                    const change = prevClose !== null ? closes[i] - prevClose : 0
                    const changePct = prevClose ? (change / prevClose) * 100 : 0
                    const changeColor = change >= 0 ? '#4dd0a5' : '#ff8a80'
                    const changeLabel = prevClose !== null
                        ? ` <span style="color:${changeColor}">(${change >= 0 ? '+' : ''}${change.toFixed(2)}, ${change >= 0 ? '+' : ''}${changePct.toFixed(2)}%)</span>`
                        : ''
                    const rows: string[] = [
                        `<b>${xLabels[i]} UTC</b>`,
                        `Open: ${fmtMoney(opens[i])}`,
                        `High: ${fmtMoney(highs[i])}`,
                        `Low: ${fmtMoney(lows[i])}`,
                        `Prev Close: ${prevClose !== null ? fmtMoney(prevClose) : '—'}`,
                        `Close: ${fmtMoney(closes[i])}${changeLabel}`,
                        `Volume: ${fmtVolume(volumes[i])}`,
                    ]
                    const localTrades = trades.filter((tr) => tr.tick - start === i)
                    for (const tr of localTrades) {
                        rows.push(`<span style="color:${tr.side === 'buy' ? '#4dd0a5' : '#ff8a80'}"><b>${tr.side === 'buy' ? 'BUY' : 'SELL'} ${tr.shares}</b> @ ${fmtMoney(tr.price)}${tr.note ? ` — ${tr.note}` : ''}</span>`)
                    }
                    const localEvents = events.filter((e) => {
                        const et = Date.parse(e.time)
                        const j = times.findIndex((x) => x >= et)
                        return j === i
                    })
                    for (const e of localEvents) {
                        const evColor = EVENT_COLORS[e.importance] ?? '#ef6c00'
                        const impLabel = e.importance.charAt(0).toUpperCase() + e.importance.slice(1)
                        rows.push(`<span style="color:${evColor}">●</span> <span style="color:#7a8fa6;font-size:0.8rem">${impLabel}</span> <b>${e.title}</b>`)
                    }
                    return rows.join('<br/>')
                },
            },
            xAxis: [
                {
                    type: 'category', data: xLabels, gridIndex: 0,
                    axisLabel: { show: false },
                    axisLine: { lineStyle: { color: '#2c4a6e' } },
                },
                {
                    type: 'category', data: xLabels, gridIndex: 1,
                    axisLine: { lineStyle: { color: '#2c4a6e' } },
                    axisLabel: { color: '#9fb3c8' },
                },
            ],
            yAxis: [
                {
                    type: 'value', scale: true, gridIndex: 0,
                    axisLabel: { color: '#9fb3c8' },
                    splitLine: { lineStyle: { color: '#1d3a5c' } },
                },
                { type: 'value', gridIndex: 1, axisLabel: { show: false }, splitLine: { show: false } },
            ],
            series: [
                {
                    name: 'Candles',
                    type: 'candlestick',
                    data: candlePoints,
                    xAxisIndex: 0,
                    yAxisIndex: 0,
                    animation: false,
                },
                {
                    name: 'Close',
                    type: 'line',
                    data: closeLine,
                    showSymbol: false,
                    // Thin and desaturated so it reads as a background trend
                    // guide rather than competing with the candles.
                    lineStyle: { width: 0.8, color: 'rgba(100, 181, 246, 0.4)' },
                    silent: true,
                    xAxisIndex: 0,
                    yAxisIndex: 0,
                    z: 4,
                    animation: false,
                },
                {
                    name: 'Trades',
                    type: 'scatter',
                    data: tradePoints,
                    xAxisIndex: 0,
                    yAxisIndex: 0,
                    z: 10,
                    animation: false,
                },
                {
                    name: 'Events',
                    type: 'scatter',
                    data: eventPoints,
                    xAxisIndex: 0,
                    yAxisIndex: 0,
                    symbol: 'diamond',
                    z: 11,
                    animation: false,
                },
                {
                    name: 'EventPulse',
                    type: 'effectScatter',
                    data: eventPulsePoints,
                    xAxisIndex: 0,
                    yAxisIndex: 0,
                    symbol: 'circle',
                    symbolSize: 18,
                    z: 10,
                    silent: true,
                    // The chart re-renders with notMerge on every tick while the
                    // simulation runs, and ECharts replays the enter animation
                    // each time. That makes the pulse ring restart from zero and
                    // visibly trail the marker as the window scrolls, so the
                    // entry animation is disabled for this series.
                    animation: false,
                    rippleEffect: {
                        brushType: 'stroke',
                        scale: 3,
                        period: 2.5,
                        number: 2,
                    },
                },
                {
                    name: 'Volume',
                    type: 'bar',
                    data: volumePoints,
                    xAxisIndex: 1,
                    yAxisIndex: 1,
                    animation: false,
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
        background: #10233c;
        border: 1px solid #2c4a6e;
        border-radius: 6px;
        padding: 0.5rem;
    }

    .range-buttons {
        display: flex;
        gap: 0.3rem;
        justify-content: flex-end;
    }

    .range-buttons button {
        padding: 0.2rem 0.8rem;
        font-size: 0.8rem;
        border: 1px solid #3d5a80;
        border-radius: 4px;
        background: #1b263b;
        color: #c9d6e4;
        cursor: pointer;
    }

    .range-buttons button:hover {
        border-color: #f0af44;
    }

    .range-buttons button.active {
        background: #f0af44;
        border-color: #f0af44;
        color: #10233c;
        font-weight: 600;
    }

    .chart {
        width: 100%;
        height: 420px;
    }
</style>