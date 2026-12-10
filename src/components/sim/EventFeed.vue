<template>
    <div class="event-feed">
        <div class="feed-header">Events (latest {{ sim.eventFeed.length }})</div>
        <div class="feed-body">
            <article v-for="(event, i) in sim.eventFeed" :key="`${event.ticker}-${event.time}-${i}`" class="event-card">
                <header>
                    <span class="importance" :class="event.importance">{{ event.importance }}</span>
                    <span class="ticker-tag">{{ event.ticker }}</span>
                    <time>{{ formatDateTime(Date.parse(event.time)) }}</time>
                </header>
                <h3>{{ event.title }}</h3>
                <p>{{ event.summary }}</p>
                <footer v-if="event.links.length">
                    <a v-for="link in event.links" :key="link" :href="link" target="_blank" rel="noopener">source</a>
                </footer>
            </article>
            <p v-if="sim.eventFeed.length === 0" class="empty">No events yet.</p>
        </div>
    </div>
</template>

<script setup lang="ts">
    import { sim } from './store'
    import { formatDateTime } from '../../lib/format'
</script>

<style scoped>
    .event-feed {
        display: flex;
        flex-direction: column;
        border: 1px solid #ddd;
        border-radius: 6px;
        overflow: hidden;
        min-height: 0;
        flex: 1;
    }

    .feed-header {
        padding: 0.4rem 0.6rem;
        background: #f5f5f5;
        font-weight: 600;
        border-bottom: 1px solid #ddd;
    }

    .feed-body {
        overflow-y: auto;
        padding: 0.5rem;
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
    }

    .event-card {
        border: 1px solid #eee;
        border-radius: 6px;
        padding: 0.5rem 0.7rem;
        text-align: left;
    }

    .event-card header {
        display: flex;
        gap: 0.5rem;
        align-items: center;
        font-size: 0.8rem;
        color: #666;
    }

    .importance {
        padding: 0 0.4rem;
        border-radius: 8px;
        text-transform: uppercase;
        font-size: 0.7rem;
        font-weight: 700;
    }

    .importance.low {
        background: #e0e0e0;
    }

    .importance.medium {
        background: #fff3cd;
    }

    .importance.high {
        background: #ffe0b2;
    }

    .importance.critical {
        background: #ffcdd2;
    }

    .ticker-tag {
        font-weight: 700;
        color: #1565c0;
    }

    .event-card h3 {
        font-size: 0.95rem;
        margin: 0.25rem 0;
    }

    .event-card p {
        font-size: 0.85rem;
        color: #444;
        margin: 0 0 0.25rem;
    }

    .event-card footer a {
        font-size: 0.8rem;
        margin-right: 0.6rem;
    }

    .empty {
        color: #888;
        text-align: center;
        padding: 1rem;
    }
</style>