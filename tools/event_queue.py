"""Build the remaining research queue, ordered newest-date-first per ticker.

`find_event_candidates.py` tells you which dates to research; this ranks them so the
work can be scheduled. Only tickers without an events file, or whose events stop
short of the most recent candidate, appear here.

Usage:
    python tools/event_queue.py --limit 20           # next 20 tickers to work
    python tools/event_queue.py --ticker MSFT        # one ticker's remaining dates
    python tools/event_queue.py --summary            # totals only
"""
import argparse
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from find_event_candidates import DATA_DIR, candidates_for_ticker, threshold_for, tickers

SINCE = '2021-12-01'


def latest_event_day(ticker):
    """Most recent event date already recorded for a ticker, or None."""
    path = os.path.join(DATA_DIR, f'{ticker}.events.json')
    if not os.path.exists(path):
        return None
    try:
        with open(path, encoding='utf-8') as fh:
            events = json.load(fh)
    except (json.JSONDecodeError, OSError):
        return None
    return max((e['time'][:10] for e in events), default=None)


def queue_entries(since=SINCE):
    """Return (ticker, remaining_clusters) for every ticker, newest work first."""
    entries = []
    for ticker, path in tickers():
        clusters = candidates_for_ticker(ticker, path, threshold_for(ticker), since)
        done = latest_event_day(ticker)
        if done:
            clusters = [c for c in clusters if c['end'] > done]
        if clusters:
            entries.append((ticker, clusters))
    return entries


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--ticker')
    parser.add_argument('--limit', type=int, default=0)
    parser.add_argument('--summary', action='store_true')
    args = parser.parse_args()

    entries = queue_entries()
    total = sum(len(c) for _, c in entries)

    if args.summary:
        print(f'{len(entries)} tickers still need work, {total} candidate clusters total')
        return 0

    if args.ticker:
        entries = [e for e in entries if e[0] == args.ticker]

    for ticker, clusters in entries[:args.limit or None]:
        newest = clusters[-1]['end']
        print(f'\n{ticker}: {len(clusters)} cluster(s), newest {newest}')
        for c in clusters[-8:]:
            span = '' if c['start'] == c['end'] else f"..{c['end']}"
            print(f'    {c["start"]}{span:<12} {c["move"]:+.1%}')
    return 0


if __name__ == '__main__':
    sys.exit(main())