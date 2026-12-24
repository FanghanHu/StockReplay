"""Print daily close context for a ticker's candidate clusters.

Usage: python tools/price_context.py MSFT
       python tools/price_context.py MSFT 2026-07-30 2026-11-04
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from find_event_candidates import DATA_DIR, candidates_for_ticker, threshold_for

# Same default window the research queue uses; pass an explicit date to override.
DEFAULT_SINCE = '2021-12-01'


def daily_rows(ticker):
    path = os.path.join(DATA_DIR, f'{ticker}.stock.json')
    with open(path, encoding='utf-8') as fh:
        rows = json.load(fh)
    first = {}
    for row in rows:
        first.setdefault(row['time'][:10], row)
    return sorted(first.items())


def main():
    ticker = sys.argv[1].upper()
    args = [a for a in sys.argv[2:] if not a.startswith('--since=')]
    since = next((a.split('=', 1)[1] for a in sys.argv[2:] if a.startswith('--since=')),
                 DEFAULT_SINCE)
    only = set(args)
    days = daily_rows(ticker)
    clusters = candidates_for_ticker(ticker, os.path.join(DATA_DIR, f'{ticker}.stock.json'),
                                     threshold_for(ticker), since)
    for cluster in clusters:
        if only and not any(d in cluster for d in only):
            continue
        print(f'--- {cluster["start"]} .. {cluster["end"]}  ({cluster["move"]:+.1%})')
        start_idx = next((i for i, (d, _) in enumerate(days) if d >= cluster['start']), None)
        if start_idx is None:
            continue
        for i in range(max(0, start_idx - 2), min(len(days), start_idx + 4)):
            day, row = days[i]
            prev = days[i - 1][1]['Close'] if i else None
            move = f'{(row["Close"] - prev) / prev:+6.2%}' if prev else '   n/a'
            print(f'    {day} C={row["Close"]:>9} {move}  vol={row["Volume"]:>12,}')


if __name__ == '__main__':
    main()