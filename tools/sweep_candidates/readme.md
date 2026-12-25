# news_sweep

Bulk news-sweep tooling for the low-impact event coverage pass. This strategy
supersedes the per-ticker/per-date loop for finding *lower*-importance events:
instead of researching one stock at a time, it pulls headlines in bulk from a
date period, matches them against the project's ticker list, and queues the
ones that are not already recorded.

## Workflow

1. **Pull a period.** `python tools/news_sweep.py pull --from 2021-12-01 --to 2022-01-01`
   fetches up to ~1000 unique headlines from Google News RSS across several
   market-news query templates (general market, S&P/Nasdaq/Dow, FDA/pharma,
   M&A, banks/energy). Periods are processed **oldest first** so coverage
   builds forward through history. Google News RSS has almost no archive before
   ~2008 and thin archive before ~2015, so windows older than that return very
   few items; the tool still runs them and logs the yield.

2. **Match.** Each headline is matched against the ticker universe two ways:
   unambiguous company names (e.g. "Broadcom" -> AVGO, "Eli Lilly" -> LLY) and
   uppercase symbols. Symbols that are common English words or short ambiguous
   tickers (ALL, IT, OR, SO, UP, EU, ET, BE, ...) require a stock-context word
   in the same headline before they count, which suppresses prose false
   positives. A candidate is only kept if its publication date falls inside
   that ticker's price history and is not already within +/-3 days of an
   existing event.

3. **Review.** Candidates are written to `src/data/sweep_candidates/{from}_{to}.json`
   with a `status` field. The reviewing agent sets each candidate to `added`
   (written to the events file), `skip` (no market impact / false positive /
   opinion piece), or leaves it `new`. Re-pulling a window never clobbers
   reviewed statuses. Headlines that look like opinion or preview pieces are
   flagged with `"opinion": true` so they can be triaged quickly.

4. **Log.** One line per period is appended to `src/data/news_sweep.log`:
   date, window, headline count, candidate count, and the candidate file name.
   This is the resume point if the sweep is interrupted.

## Commands

- `python tools/news_sweep.py status` — show the sweep log and candidate file count.
- `python tools/news_sweep.py report` — count remaining `new` candidates per ticker.
- `python tools/news_sweep.py pull --from YYYY-MM-DD --to YYYY-MM-DD [--limit N]` —
  pull one window. `--limit` defaults to 1000.

## Candidate file schema

```json
{
  "window": ["2021-12-01", "2022-01-01"],
  "headlines": 430,
  "candidates": [
    {
      "ticker": "NVDA",
      "match": "name:\"Nvidia\"",
      "pub": "2021-12-21T08:00:00+00:00",
      "source": "The Motley Fool",
      "title": "Will Nvidia Stock Fly or Fall in 2022?",
      "opinion": true,
      "status": "new"
    }
  ]
}
```

## Known limits

- Google News RSS is the only archive source; it is thin before 2015 and
  effectively absent before 2008. For older periods the per-ticker EDGAR/Wayback
  workflow in `events.log` remains the better tool.
- Symbol matching is heuristic. Ambiguous tickers are suppressed by context
  requirements, but a determined false positive can still get through; the
  review pass is the safety net.
- The tool never writes to `*.events.json`. Adding events is a deliberate
  human/agent step after review, so the events files stay curated.