## this folder contains historical stock data and event data stored in the json format

stock files are named as {stockName}.stock.json, and event files are named as {stockName}.events.json

### stock data stores these data points (data is in 1 hour intervals for after 2024-12-09, then daily for dates before that)
- time: the time bar's starting time in UTC ISO format.
- High: hightest traded price
- Low: lowest traded price
- Open: first traded price
- Close: last traded price
- Volumn: Total number of shares traded

### event data stores these data points:
- time: the date and time when the event is first published by news/media
- Title: the headline of the event
- summary: a short summary of the event, no longer than 300 words.
- importance: either low, medium, high or critical
- links: an array of news posts featuring this event.

## instructions for populating the data
Use yfinance python library to pull data. Get the hourly data for last two years (what the API allows), then daily data for any dates before that.

### event data

Event files are researched by hand rather than pulled from an API, because the
value is in picking the handful of sessions that actually moved the market. The
workflow is tracked in `events.log` (one line per ticker/date finished) and the
supporting scripts are documented in `../../tools/readme.md`.

The main research pass covered 2021-12-01 to 2026-12-07. Most tickers have since
been backfilled backwards through their full price history as far as news coverage
allows, so events now frequently reach back to the 1980s and 1990s for long-listed
names. Because Google News RSS has almost no archive coverage before 2021, those
older entries were corroborated against company primary sources reached through the
Wayback Machine rather than the RSS tool, and every entry still carries a real
publisher or IR link.

`tools/event_coverage.py` reports how much of each ticker's history is covered and
which years appear, which is the way to find tickers that still need a backfill.
Very old bars are often sub-dollar split-adjusted prices, where a 10% move is a
single cent and the percentage reflects rounding rather than news; those dates are
skipped rather than written up.

Only events that affected the market are recorded; minor product updates, executive
changes and routine analyst notes are skipped. `TP` has no events because the
ticker trades around 50,000 shares a day and no market-moving coverage exists.
