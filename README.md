# Stock Replay
[Play here](https://fanghanhu.github.io/StockReplay/)

Simulation game. vue.js. E-chart.js. TypeScript. Test oriented development.

Test your trading skills with real data: select one or more stocks and a date
range, then replay real price data and key events from that period. Compete
against the "just hold" baseline and a random-trading bot, and see how much you
can come out on top.

## Running the app

```sh
npm install
npm run dev      # start the dev server
npm test         # run the jest unit tests (game logic in src/lib)
npm run build    # type-check + production build
```

## How it works

- The start screen ([src/components/start](src/components/start)) lets you pick a
  from/to date and any number of stocks; the player begins with $10,000.
- The simulation screen ([src/components/sim](src/components/sim)) replays the
  market tick by tick on a shared timeline of all selected stocks. You can buy,
  sell, place limit orders and stop-losses, and watch news events stream in.
- The status bar compares your net worth against a per-stock "just hold"
  baseline (all cash into that stock at the start) and a random trader that
  makes one random trade every 1–100 ticks.
- All game logic lives in [src/lib](src/lib) (timeline, engine, traders, data
  loading) and is covered by unit tests.
- Stock and event data live in [src/data](src/data); see its readme for the
  data schema and how to populate it.

## Conventions
- Keep related components grouped in a folder.
- Create readme.md for new folders to explain the contents.
- Use 4 space Tabs instead of spaces for indentation

## Workflow
- Do not commit changes
- Don't add new dependencies without asking first.
- If requirements are ambiguous, ask before writing a lot of code.