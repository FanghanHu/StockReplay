"""List the trading days worth researching for each ticker's events.

Researching every calendar day across all tickers is impractical, so this uses the
price files themselves: a day is a candidate when the close-to-close move is at least
`--threshold` in absolute value. Consecutive candidate days are merged into one cluster
because a single story often spans several sessions.

Usage:
    python tools/find_event_candidates.py                 # print a summary table
    python tools/find_event_candidates.py --ticker AAPL   # print one ticker's days
    python tools/find_event_candidates.py --json          # machine-readable output

Written to be re-run at any time; it only reads src/data/*.stock.json.
"""
import argparse
import json
import os

DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'src', 'data')

# Tickers whose normal daily move is small, so a lower threshold is still meaningful.
LOW_VOL_THRESHOLD = 0.04
HIGH_VOL_THRESHOLD = 0.06

ETF_TICKERS = {
    'SPY', 'QQQ', 'VOO', 'SMH', 'SCHD', 'SOXL', 'SOXS', 'TQQQ', 'MAGA', 'PST', 'SPCX',
}


def daily_closes(rows):
    """Collapse intraday bars to the first bar of each calendar day."""
    first_of_day = {}
    for row in rows:
        day = row['time'][:10]
        if day not in first_of_day:
            first_of_day[day] = row
    return sorted(first_of_day.items())


def candidates_for_ticker(ticker, path, threshold, since, gap_days=3):
    """Return candidate clusters for one ticker as a list of [startDate, endDate, move].

    `move` is the actual close-to-close change across the cluster, computed from the
    price file rather than by chaining individual daily moves. Chaining drifts badly
    when a run of hits contains a gap or an extreme print: a single bad bar once
    produced a reported cluster move below -100%, which no long position can suffer.
    """
    with open(path) as fh:
        rows = json.load(fh)
    days = [(day, row) for day, row in daily_closes(rows) if day >= since]
    closes = {day: row['Close'] for day, row in days}
    hits = []
    for i in range(1, len(days)):
        prev_close = days[i - 1][1]['Close']
        close = days[i][1]['Close']
        if not prev_close:
            continue
        move = (close - prev_close) / prev_close
        if abs(move) >= threshold:
            hits.append((days[i][0], move))

    clusters = []
    for day, move in hits:
        if clusters and _days_between(clusters[-1][1], day) <= gap_days:
            start, end, _ = clusters[-1]
            clusters[-1] = (start, day, None)
        else:
            clusters.append((day, day, None))

    result = []
    for start, end, _ in clusters:
        # Measure the cluster from the close before it opens, so the figure reflects
        # what a holder actually experienced over the window.
        prior = _prior_close(closes, start)
        final = closes.get(end)
        if not prior or not final:
            continue
        result.append({'start': start, 'end': end, 'move': round((final - prior) / prior, 4)})
    return result


def _prior_close(closes, start):
    """Close of the most recent trading day strictly before `start`."""
    earlier = [d for d in closes if d < start]
    return closes[max(earlier)] if earlier else None


def _days_between(a, b):
    from datetime import date
    ya, ma, da = (int(x) for x in a.split('-'))
    yb, mb, db = (int(x) for x in b.split('-'))
    return abs((date(yb, mb, db) - date(ya, ma, da)).days)


def tickers():
    names = [n for n in sorted(os.listdir(DATA_DIR)) if n.endswith('.stock.json')]
    return [(n.split('.')[0], os.path.join(DATA_DIR, n)) for n in names]


def threshold_for(ticker):
    return LOW_VOL_THRESHOLD if ticker in ETF_TICKERS else HIGH_VOL_THRESHOLD


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--ticker', help='limit output to one ticker')
    parser.add_argument('--since', default='2021-12-01', help='ignore earlier dates (YYYY-MM-DD)')
    parser.add_argument('--json', action='store_true', help='emit JSON instead of a table')
    args = parser.parse_args()

    selected = [t for t in tickers() if not args.ticker or t[0] == args.ticker]
    result = {}
    for ticker, path in selected:
        result[ticker] = candidates_for_ticker(ticker, path, threshold_for(ticker), args.since)

    if args.json:
        print(json.dumps(result, indent=2))
        return

    print(f'{"ticker":<7} {"clusters":>8} {"days":>6}  newest')
    for ticker in sorted(result):
        clusters = result[ticker]
        days = sum(_days_between(c['start'], c['end']) + 1 for c in clusters)
        newest = clusters[-1]['end'] if clusters else '-'
        print(f'{ticker:<7} {len(clusters):>8} {days:>6}  {newest}')
    total = sum(len(v) for v in result.values())
    print(f'\ntotal clusters: {total}')


if __name__ == '__main__':
    main()