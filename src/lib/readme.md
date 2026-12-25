# src/lib

Framework-agnostic game logic for Stock Replay. Everything here is plain
TypeScript with no Vue or DOM dependencies, so it is covered by jest unit
tests in `__tests__/`.

- `types.ts` — shared interfaces (stock series, events, orders, trades) and the starting cash constant.
- `market.ts` — the shared simulation timeline: merges per-stock bar times into one ascending timeline, provides binary search helpers, and resolves prices at a timeline tick. `lastBarIndexAt` maps a wall-clock time onto a stock's own bar index, which views need because stocks can have different bar counts per day.
- `rng.ts` — deterministic PRNG (mulberry32) and the random-trader action gap (1–100 ticks).
- `trader.ts` — `RandomTrader`, the fake player that makes one random buy/sell every 1–100 ticks, buying only what its cash allows and selling only shares it holds.
- `engine.ts` — `Engine`: drives the replay tick by tick, tracks cash/positions/pending orders, executes market and pending orders, emits tick/trade events, computes the per-stock "just hold" baseline net worth, and hosts synthetic random traders.
- `dataLoader.ts` — loads `src/data/*.stock.json` and `*.events.json` through Vite's `import.meta.glob`, converts rows to typed arrays, trims to the selected date range, and reports progress.
- `preferences.ts` — localStorage-backed player preferences: the last selected ticker and the drafted portfolio, so a restart or page refresh reopens on the player's previous choice instead of a fresh random draft.

Tests live in `__tests__/` and run via the repo's jest config
(`npm test`).