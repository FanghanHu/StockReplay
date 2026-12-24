"""Check whether each event's implied direction matches the actual price move.

Leveraged and inverse ETF events must describe the move in the direction the fund
actually traded. This compares every event date against the stock file and flags
events whose wording implies a direction that contradicts the bar.

Usage: python tools/check_event_direction.py SOXS
"""
import json
import os
import re
import sys

DATA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'src', 'data')

UP_WORDS = re.compile(r'\b(surges?|soars?|rall(?:y|ies|ied)|jumps?|gains?|climbs?|'
                      r'pops?|rises?|advances?|spikes?|rebounds?|'
                      r'best day|record high|all-time high)\b', re.I)
DOWN_WORDS = re.compile(r'\b(plunge[sd]?|sinks?|falls?|drops?|crater[sed]?|slides?|'
                        r'slumps?|tumbles?|sells off|wipeout|rout|crash(?:es|ed)?|'
                        r'loses?|losses|worst day|bear market|correction)\b', re.I)
# Wording that describes the underlying market or the fund's counterpart rather
# than the fund's own move, e.g. "tariff truce ignites a chip surge".
MARKET_CONTEXT = re.compile(
    r'\b(as|while|against|truce|deal|news|reports?|warns?|concerns?|probe|'
    r'send[s]? .{0,30} (to|higher|records?)|lifts?|ignites?|pushes?|'
    r'sparks?|launches?|ends?|snaps?)\b', re.I)


def daily_closes(path):
    with open(path, encoding='utf-8') as fh:
        rows = json.load(fh)
    first = {}
    for row in rows:
        first.setdefault(row['time'][:10], row)
    days = sorted(first.items())
    return days


def move_on(days, date):
    """Close-to-close move for the first bar on or after `date`."""
    idx = next((i for i, (d, _) in enumerate(days) if d >= date), None)
    if idx is None or idx == 0:
        return None
    prev = days[idx - 1][1]['Close']
    if not prev:
        return None
    return (days[idx][1]['Close'] - prev) / prev


def fund_direction(text):
    """Direction implied for the fund itself, from the opening clause of the title.

    Titles like "Inverse chip fund falls 21.6% as the tariff truce ignites a surge"
    describe the market moving up while the fund moves down, so only the leading
    clause that names the fund is judged. Titles that describe the underlying market
    instead of the fund ("Fed's dot-plot shock ends the rally") are skipped, since
    their wording carries no claim about the fund's own direction.
    """
    head = re.split(r'\s+(?:as|while|against|after|before|on|when)\s+', text, maxsplit=1,
                    flags=re.I)[0]
    # Require the title to name the fund's own move, e.g. "fund gains" or "fund falls".
    if not re.search(r'\b(?:fund|etf|shares?|stock)\b[^.]{0,40}?'
                     r'(?:gains?|falls?|drops?|jumps?|rises?|climbs?|surges?|soars?|'
                     r'slumps?|tumbles?|plunges?|loses?|craters?|slides?|rebounds?|'
                     r'advances?|rallies|rally|selloff|sells)', head, re.I):
        return None
    ups = len(UP_WORDS.findall(head))
    downs = len(DOWN_WORDS.findall(head))
    if ups == downs:
        return None
    return ups > downs


def main():
    ticker = sys.argv[1].upper()
    path = os.path.join(DATA, f'{ticker}.events.json')
    with open(path, encoding='utf-8') as fh:
        events = json.load(fh)
    days = daily_closes(os.path.join(DATA, f'{ticker}.stock.json'))

    mismatches = 0
    for event in events:
        date = event['time'][:10]
        change = move_on(days, date)
        if change is None or abs(change) < 0.03:
            continue
        leans_up = fund_direction(event['Title'])
        if leans_up is None or leans_up == (change > 0):
            continue
        mismatches += 1
        print(f'{date} move={change:+7.2%} wording={"up" if leans_up else "down"}  '
              f'{event["Title"][:64]}')

    print(f'\n{ticker}: {len(events)} events, {mismatches} direction mismatch(es)')
    return 1 if mismatches else 0


if __name__ == '__main__':
    sys.exit(main())