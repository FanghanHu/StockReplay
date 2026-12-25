# tools

Helper scripts used while developing Stock Replay. They are not part of the app bundle.

- `validate_data.py` — validates every `src/data/*.stock.json` against the schema documented in `src/data/readme.md`: required keys (`time`, `Open`, `High`, `Low`, `Close`, `Volume`), strictly ascending and unique times, numeric OHLCV values, `High >= Low`, non-negative volume. Run with `python tools/validate_data.py`.
- `check_json.py` — verifies every JSON file in `src/data` parses as strict JSON (bundlers reject `NaN`, which is why `repair_nan.py` exists).
- `repair_nan.py` — replaces `NaN` OHLCV values (emitted by yfinance for halted/missing bars) with the previous row's close, since `NaN` is invalid JSON.
- `remove_dup_daily.py` ? removes the 05:00 UTC daily bar on days that also
  contain hourly bars. The stock files concatenate daily and hourly yfinance
  pulls that used different price adjustments for some tickers, so the daily
  bar sat at a different price level than the hourly bars on the same day and
  produced a visible jump at the day boundary on the chart. Hourly bars win;
  days with only a daily bar (the pre-hourly history) are untouched. Run with
  `--dry-run` to preview.
- `sort_stock_files.py` — re-sorts `src/data/*.stock.json` rows by time in place. The original daily+hourly pulls were concatenated as two ascending blocks, so rows were grouped instead of fully sorted; the engine requires one ascending timeline. Output is compact JSON.
- `generate_mock_events.py` — generates clearly-labeled mock `*.events.json` files (per the schema in `src/data/readme.md`) for a set of tickers. Real events will replace these later.
- `validate_events.py` — validates every `src/data/*.events.json` against the schema in `src/data/readme.md`: required keys, `importance` in the allowed set, ISO-8601 UTC times, ascending order, non-empty summaries under 300 words, and a non-empty `links` array. Run with `python tools/validate_events.py`.
- `check_event_direction.py TICKER` — checks that each event's wording describes the fund's or stock's actual move. Essential for leveraged and inverse ETFs, where it is easy to describe the bull fund's direction in the bear fund's file. Run with `python tools/check_event_direction.py SOXS`.
- `check_price_sanity.py TICKER` — flags bars whose close falls outside that day's traded high/low range, which indicates corrupt data rather than a real move. Run with `python tools/check_price_sanity.py RR`.

## Researching events

Event data is gathered by hand, newest date first, one ticker at a time (see the
workflow section of `AGENTS.md`). Three scripts support that loop:

- `find_event_candidates.py` — ranks the days worth researching. Rather than
  reading every calendar day, it flags sessions where the close-to-close move
  exceeded a threshold and merges runs of consecutive flagged days into clusters,
  since one story usually spans several sessions. ETFs get a lower threshold than
  single stocks. Each cluster's move is measured from the price file rather than by
  chaining daily moves, which would otherwise drift into impossible figures.
- `price_context.py TICKER [dates...]` — prints daily closes and volume around
  those clusters, so a move can be matched to the right story. Dates that are not
  cluster boundaries are matched against any cluster whose start or end date they
  equal, so `price_context.py GOOGL 2012-05-18` still works; add `--since=YYYY-MM-DD`
  to widen the window back through history (it defaults to `2021-12-01`).
- `research_events.py TICKER DATE` — pulls the headlines that hit the tape around a
  date from Google News RSS, which supports `after:`/`before:` date operators and
  needs no API key. Output is compact: syndicated duplicates are collapsed, opinion
  columns and price-target pieces are filtered out, and wire services sort first.

`event_queue.py` combines these: it lists which tickers still have unresearched
clusters, excluding dates already covered by an `*.events.json` file.

`check_event_direction.py` is a safety net run after writing. Leveraged and inverse
ETFs are the main risk: a 3x bear fund file that reuses the bull fund's narrative
will read as correct but describe the opposite move. The checker compares each
title's stated direction against the fund's own bars and flags contradictions.

`event_coverage.py` reports how much of each ticker's price history is covered by
events, and which years appear. Use it to decide where a backfill pass is needed.

`find_event_candidates.py --since` defaults to `2021-12-01`, the window the main
research pass used. Pre-2021 history is covered separately and needs a higher
threshold (around 10-15%) to stay tractable, since the full history contains over
12,000 candidate days.

Two known limits of the RSS source: article links are opaque Google redirect IDs
rather than canonical publisher URLs, so `links` entries point at the publisher's
own newsroom or press release where one is known. Older dates can return thin
coverage for small-cap tickers.

## Bulk news sweep

`news_sweep.py` implements a different research strategy for low-impact
coverage: instead of researching one ticker at a time, it pulls ~1000
headlines per date period from Google News RSS, matches them against the
project's ticker list, and queues candidates that are not already recorded.
Periods are processed oldest first, and progress is tracked in
`src/data/news_sweep.log`. See `sweep_candidates/readme.md` for the full
workflow, candidate schema, and known limits.

- `python tools/news_sweep.py pull --from YYYY-MM-DD --to YYYY-MM-DD [--limit N]` ?
  pull one window and write candidates to `src/data/sweep_candidates/`.
- `python tools/news_sweep.py status` ? show sweep progress.
- `python tools/news_sweep.py report` ? count remaining candidates per ticker.

The tool never writes to `*.events.json`; adding events is a deliberate review
step so the events files stay curated.

## External source lookup

`source_lookup.py` is the single entry point for the non-news sources used while
researching events. **Do not create one-off probe scripts per query** — every
subcommand takes flags for dates, limits, and filters, and `--raw` prints the
untouched response for further piping:

- `edgar "query" [--cik CIK] [--forms 8-K,10-Q] [--from/--to YYYY-MM-DD]` — SEC
  EDGAR full-text search (efts.sec.gov). Prints filing date, form, CIK, accession
  number, and company for each hit.
- `edgar-list CIK ACCESSION` — lists the files in a filing directory.
- `edgar-doc CIK ACCESSION FILENAME [--limit N]` — prints a filing document as
  plain text; `.zip` exhibits are extracted automatically.
- `wayback URL [--from/--to YYYY-MM-DD] [--filter "statuscode:200"] [--no-collapse]` —
  Wayback Machine CDX capture listing. Image/script/asset noise is filtered out
  unless `--raw` is used.
- `news "query" [--from/--to YYYY-MM-DD]` — Google News RSS headlines. For the
  main ticker/date research loop prefer `research_events.py`; this is the
  ad-hoc variant for arbitrary source hunting.
