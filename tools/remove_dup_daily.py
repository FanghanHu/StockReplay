"""Remove the daily 05:00 UTC bar on days that also have hourly bars.

The stock files concatenate three yfinance pulls: an old daily pull (04:00/05:00
UTC bars), a newer daily pull (05:00 UTC bars), and an hourly pull (14:30-20:30
UTC bars, after 2024-12-09). The newer daily pull used a different price
adjustment than the hourly pull for ~29 tickers, so on the same day the 05:00
bar sits at a different price level than the hourly bars, producing a visible
jump at the day boundary on the chart.

The hourly bars are the richer series, so this script deletes the 05:00 bar on
any day that contains at least one non-05:00 bar, leaving one clean series per
day. Days that only have a daily bar (the 04:00/05:00 pre-hourly history) are
untouched.

Usage:
    python tools/remove_dup_daily.py            # apply in place
    python tools/remove_dup_daily.py --dry-run  # report only
"""
import argparse
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT, 'src', 'data')
DAILY_TIME = '05:00'


def clean_file(path, apply):
    with open(path, encoding='utf-8') as fh:
        rows = json.load(fh)

    by_day = {}
    for r in rows:
        by_day.setdefault(r['time'][:10], []).append(r)

    removed = 0
    kept = []
    for day in sorted(by_day):
        bars = by_day[day]
        has_hourly = any(b['time'][11:16] != DAILY_TIME for b in bars)
        if has_hourly:
            dups = [b for b in bars if b['time'][11:16] == DAILY_TIME]
            removed += len(dups)
            kept.extend(b for b in bars if b['time'][11:16] != DAILY_TIME)
        else:
            kept.extend(bars)

    if removed and apply:
        kept.sort(key=lambda r: r['time'])
        with open(path, 'w', encoding='utf-8') as fh:
            json.dump(kept, fh, separators=(',', ':'))
    return len(rows), removed, len(kept)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--dry-run', action='store_true', help='report without writing')
    args = parser.parse_args(argv)

    total_removed = 0
    affected = []
    for name in sorted(os.listdir(DATA_DIR)):
        if not name.endswith('.stock.json'):
            continue
        before, removed, after = clean_file(os.path.join(DATA_DIR, name),
                                            not args.dry_run)
        if removed:
            affected.append((name[:-len('.stock.json')], removed, before, after))
            total_removed += removed

    for ticker, removed, before, after in affected:
        print(f'{ticker:<6} removed {removed:>5} daily bars ({before} -> {after} rows)')
    verb = 'removed' if not args.dry_run else 'would remove'
    print(f'\n{verb} {total_removed} duplicate daily bars across {len(affected)} files')
    return 0


if __name__ == '__main__':
    sys.exit(main())