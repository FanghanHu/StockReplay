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
        border: 1px solid #2c4a6e;
        border-radius: 6px;
        overflow: hidden;
        min-height: 0;
        flex: 1;
        background: #10233c;
    }

    .feed-header {
        padding: 0.4rem 0.6rem;
        background: #16304f;
        font-weight: 600;
        border-bottom: 1px solid #2c4a6e;
        color: #e0e6f0;
    }

    .feed-body {
        overflow-y: auto;
        padding: 0.5rem;
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
    }

    .event-card {
        border: 1px solid #1d3a5c;
        border-radius: 6px;
        padding: 0.5rem 0.7rem;
        text-align: left;
        background: #0d1f35;
    }

    .event-card header {
        display: flex;
        gap: 0.5rem;
        align-items: center;
        font-size: 0.8rem;
        color: #9fb3c8;
    }

    .importance {
        padding: 0 0.4rem;
        border-radius: 8px;
        text-transform: uppercase;
        font-size: 0.7rem;
        font-weight: 700;
    }

    .importance.low {
        background: #37474f;
        color: #cfd8dc;
    }

    .importance.medium {
        background: #5d4a1f;
        color: #ffe082;
    }

    .importance.high {
        background: #6e3c1f;
        color: #ffcc80;
    }

    .importance.critical {
        background: #6e1f1f;
        color: #ef9a9a;
    }

    .ticker-tag {
        font-weight: 700;
        color: #64b5f6;
    }

    .event-card h3 {
        font-size: 0.95rem;
        margin: 0.25rem 0;
        color: #e0e6f0;
    }

    .event-card p {
        font-size: 0.85rem;
        color: #b0bec9;
        margin: 0 0 0.25rem;
    }

    .event-card footer a {
        font-size: 0.8rem;
        margin-right: 0.6rem;
        color: #64b5f6;
    }

    .empty {
        color: #7a8ca3;
        text-align: center;
        padding: 1rem;
    }
</style>