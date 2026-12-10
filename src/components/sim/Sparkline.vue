<template>
    <svg class="sparkline" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true">
        <polyline v-if="polyline" :points="polyline" fill="none" :stroke="up ? '#2e7d32' : '#c62828'"
            stroke-width="1.5" vector-effect="non-scaling-stroke" />
        <text v-else x="50" y="15" text-anchor="middle" font-size="8" fill="#999">no data</text>
    </svg>
</template>

<script setup lang="ts">
    import { computed } from 'vue'

    const props = defineProps<{
        points: number[]
        up: boolean
    }>()

    const polyline = computed(() => {
        const pts = props.points
        if (pts.length < 2) return ''
        const min = Math.min(...pts)
        const max = Math.max(...pts)
        const span = max - min || 1
        return pts
            .map((p, i) => {
                const x = (i / (pts.length - 1)) * 100
                const y = 22 - ((p - min) / span) * 20
                return `${x.toFixed(1)},${y.toFixed(1)}`
            })
            .join(' ')
    })
</script>

<style scoped>
    .sparkline {
        width: 100%;
        height: 24px;
        display: block;
        margin: 2px 0;
    }
</style>