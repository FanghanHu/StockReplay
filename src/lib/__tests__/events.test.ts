import { describe, it, expect } from '@jest/globals'
import { openingEventFeed } from '../events'
import type { StockEvent } from '../types'

function event(time: string): StockEvent {
    return {
        time,
        ticker: 'TEST',
        title: `event at ${time}`,
        summary: 'summary',
        importance: 'medium',
        links: ['https://example.com'],
    }
}

describe('openingEventFeed', () => {
    const events = [
        event('2024-01-10T00:00:00Z'),
        event('2024-06-10T00:00:00Z'),
        event('2025-01-10T00:00:00Z'),
    ]

    it('hides events after the simulation start so the future stays unknown', () => {
        const feed = openingEventFeed(events, Date.parse('2024-09-01T00:00:00Z'), 50)
        expect(feed.map((e) => e.time)).toEqual([
            '2024-06-10T00:00:00Z',
            '2024-01-10T00:00:00Z',
        ])
    })

    it('includes an event exactly on the start tick', () => {
        const feed = openingEventFeed(events, Date.parse('2024-06-10T00:00:00Z'), 50)
        expect(feed[0].time).toBe('2024-06-10T00:00:00Z')
    })

    it('returns newest first, capped at the feed size', () => {
        const feed = openingEventFeed(events, Date.parse('2025-06-01T00:00:00Z'), 2)
        expect(feed.map((e) => e.time)).toEqual([
            '2025-01-10T00:00:00Z',
            '2024-06-10T00:00:00Z',
        ])
    })

    it('is empty when the simulation starts before every event', () => {
        expect(openingEventFeed(events, Date.parse('2020-01-01T00:00:00Z'), 50)).toEqual([])
    })
})