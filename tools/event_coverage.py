"""Report how evenly events are spread across each ticker's price history.

Gathering events covered the last five years. This shows the gap between the oldest
price bar and the oldest recorded event, so the remaining historical work can be
planned. Run with no arguments for a summary, or pass tickers to inspect.

Usage:
    python tools/event_coverage.py
    python tools/event_coverage.py AAPL NVDA
"""
import json
import os
from collections import Counter

DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'src', 'data')


def price_span(ticker):
    path = os.path.join(DATA_DIR, f'{ticker}.stock.json')
    with open(path, encoding='utf-8') as fh:
        rows = json.load(fh)
    days = sorted({r['time'][:10] for r in rows})
    return days[0], days[-1], len(days)


def event_span(ticker):
    path = os.path.join(DATA_DIR, f'{ticker}.events.json')
    if not os.path.exists(path):
        return None, None, 0
    with open(path, encoding='utf-8') as fh:
        events = json.load(fh)
    if not events:
        return None, None, 0
    years = Counter(e['time'][:4] for e in events)
    return events[0]['time'][:10], events[-1]['time'][:10], len(events), years


def main():
    stock_tickers = sorted(n.split('.')[0] for n in os.listdir(DATA_DIR) if n.endswith('.stock.json'))
    requested = [t.upper() for t in __import__('sys').argv[1:]] or stock_tickers

    print(f'{"ticker":<7} {"price data":<24} {"events":<24} {"count":>5}  years covered')
    print('-' * 100)
    uncovered = []
    for ticker in requested:
        first_day, last_day, n_days = price_span(ticker)
        span = event_span(ticker)
        if span is None or span[2] == 0:
            print(f'{ticker:<7} {first_day} -> {last_day}   {"none":<24} {0:>5}')
            uncovered.append(ticker)
            continue
        e_first, e_last, count, years = span
        # How much of the price history predates the first event?
        gap = 'FULL' if e_first <= first_day else f'{first_day}..{e_first} bare'
        year_list = ' '.join(sorted(years))
        print(f'{ticker:<7} {first_day} -> {last_day}   {e_first} -> {e_last}   '
              f'{count:>5}  {gap}  [{year_list}]')
        if e_first > '2022-01-01':
            uncovered.append(ticker)

    print(f'\n{len(uncovered)} ticker(s) with little or no early history covered: '
          f'{", ".join(uncovered) if uncovered else "none"}')


if __name__ == '__main__':
    main()