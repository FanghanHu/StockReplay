# src/components/sim

Simulation screen components for Stock Replay.

- `store.ts` — the shared reactive simulation state (`sim`), plus `startSimulation`, `resetSim`, `selectTicker`, and helper selectors used by every sim component. The selected ticker is persisted to localStorage (see `src/lib/preferences.ts`) so the next game reopens on the stock the player last viewed.
- `Simulate.vue` — the top-level simulate screen: status bar on top, then stock list / main display / trade panel. It owns the chart range state (Day/Week/Month/Max) and converts it to a bar window.
- `StatusBar.vue` — date/time, net worth vs the "just hold" and random-trader baselines, pause/resume, speed slider, restart. Hovering "You:" shows a portfolio popup (cash, open positions valued at the latest price, trade count and realized P/L); the baseline chips show the same kind of breakdown for the fake players.
- `StockList.vue` — scrollable list of all stocks with held/traded grouping, mini charts, and % change.
- `StockChart.vue` — ECharts price line + volume bars with trade and event markers, plus the Day/Week/Month/Max range buttons above it.
- `StockInfo.vue` — info panel for the selected stock (price, position, P/L).
- `EventFeed.vue` — scrollable list of the most recent event cards across all stocks.
- `TradePanel.vue` — account card (cash + invested market value of open positions), buy/sell/limit/stop-loss buttons, pending order list, and the trade modal.
- `Toast.vue` — a 5-second auto-dismissing toast (bottom-right) shown whenever a pending limit or stop-loss order fills; triggered from the engine's trade events in `store.ts`.

`Simulate.vue` owns the tick loop (a `setInterval` whose period is derived from
the speed control) and calls into the `Engine` from `src/lib`.