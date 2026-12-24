"""Validate every src/data/*.events.json against the schema in src/data/readme.md.

Checks: parses as strict JSON, required keys present, importance in the allowed set,
time is ISO-8601 UTC, links is a list of strings, summaries are non-empty and under
300 words, and events are sorted by time.

Usage: python tools/validate_events.py
"""
import json
import os
import re
import sys

DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'src', 'data')
IMPORTANCE = {'low', 'medium', 'high', 'critical'}
ISO_TIME = re.compile(r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$')
MAX_WORDS = 300


def check_file(path, ticker):
    errors = []
    with open(path, encoding='utf-8') as fh:
        raw = fh.read()
    try:
        events = json.loads(raw)
    except json.JSONDecodeError as exc:
        return [f'invalid JSON: {exc}']
    if not isinstance(events, list):
        return ['top level must be an array']

    previous = ''
    for i, event in enumerate(events):
        where = f'event {i}'
        for key in ('time', 'Title', 'summary', 'importance', 'links'):
            if key not in event:
                errors.append(f'{where}: missing {key}')
        if len(event) != 5:
            extra = set(event) - {'time', 'Title', 'summary', 'importance', 'links'}
            if extra:
                errors.append(f'{where}: unexpected keys {sorted(extra)}')
        when = event.get('time', '')
        if when and not ISO_TIME.match(when):
            errors.append(f'{where}: time {when!r} is not YYYY-MM-DDTHH:MM:SSZ')
        if when and when < previous:
            errors.append(f'{where}: out of order, {when} follows {previous}')
        previous = max(previous, when)
        if event.get('importance') not in IMPORTANCE:
            errors.append(f'{where}: bad importance {event.get("importance")!r}')
        summary = event.get('summary', '')
        if not isinstance(summary, str) or not summary.strip():
            errors.append(f'{where}: empty summary')
        else:
            words = len(summary.split())
            if words > MAX_WORDS:
                errors.append(f'{where}: summary is {words} words (max {MAX_WORDS})')
        links = event.get('links')
        if not isinstance(links, list) or not all(isinstance(x, str) for x in links):
            errors.append(f'{where}: links must be a list of strings')
        elif not links:
            errors.append(f'{where}: links is empty')
    return errors


def main():
    names = sorted(n for n in os.listdir(DATA_DIR) if n.endswith('.events.json'))
    if not names:
        print('no events files found')
        return 0
    total_events = 0
    failed = 0
    for name in names:
        ticker = name.split('.')[0]
        errors = check_file(os.path.join(DATA_DIR, name), ticker)
        with open(os.path.join(DATA_DIR, name), encoding='utf-8') as fh:
            count = len(json.load(fh)) if not errors else 0
        total_events += count
        if errors:
            failed += 1
            print(f'{ticker}: {len(errors)} problem(s)')
            for err in errors[:6]:
                print(f'    {err}')
    print(f'\nchecked {len(names)} events files, {total_events} events, {failed} file(s) with problems')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())