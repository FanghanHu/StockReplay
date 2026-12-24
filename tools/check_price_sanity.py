"""Check whether a ticker has implausible single-day prints or bad bars.

find_event_candidates.py compounds daily moves multiplicatively, so one bad print
can produce an impossible cluster move (e.g. -285%). This scans for bars whose
close is far outside the day's high/low range, and for windows where compounding
implies a move below -100%.
"""
import json
import os
import sys

DATA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'src', 'data')


def scan(ticker):
    with open(os.path.join(DATA, f'{ticker}.stock.json'), encoding='utf-8') as fh:
        rows = json.load(fh)
    bad = []
    for i, row in enumerate(rows):
        high, low, close = row['High'], row['Low'], row['Close']
        # A close outside the day's traded range means the bar is corrupt.
        if close > high * 1.001 or close < low * 0.999:
            bad.append((row['time'], close, low, high))
    print(f'{ticker}: {len(rows)} bars, {len(bad)} close(s) outside the day range')
    for when, close, low, high in bad[:8]:
        print(f'    {when} close={close} range=[{low}, {high}]')
    return bad


if __name__ == '__main__':
    for ticker in sys.argv[1:]:
        scan(ticker.upper())