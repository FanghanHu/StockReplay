"""Look up news for a ticker around a date so events can be written by hand.

Google News RSS supports `after:`/`before:` date operators, which lets us pull the
headlines that hit the tape on a given day without an API key. Output is deliberately
compact: duplicates collapsed, low-signal commentary dropped, and sources ranked so the
wire stories sit at the top.

Usage:
    python tools/research_events.py AAPL 2026-07-30
    python tools/research_events.py AAPL 2026-07-30 --window 3 --limit 40
    python tools/research_events.py NVDA 2026-01-28 --links
"""
import argparse
import html
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date, timedelta

USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'

# Google News starts returning 429 after a burst of requests, so space out calls
# and back off rather than losing a date.
MIN_SECONDS_BETWEEN_CALLS = 2.5
_MAX_ATTEMPTS = 5
_last_call = 0.0

# Higher score sorts first. Wire services and exchange filings beat opinion columns.
SOURCE_SCORE = {
    'reuters': 100, 'bloomberg': 100, 'associated press': 98, 'ap news': 98,
    'wsj': 95, 'the wall street journal': 95, 'cnbc': 88, 'marketwatch': 86,
    'barron': 84, 'fortune': 80, 'axios': 80, 'business insider': 76,
    'businesswire': 74, 'prnewswire': 74, 'globenewswire': 74, 'finance yahoo': 72,
    'yahoo finance': 72, 'seeking alpha': 68, 'investopedia': 66, 'tipranks': 64,
    'benzinga': 62, 'marketbeat': 60, 'thestreet': 58, 'motley fool': 40,
    'fool.com': 40, 'seekingalph': 40,
}

# Headlines matching these are reaction/commentary rather than the event itself.
NOISE_TITLE = re.compile(
    r'\b(should you buy|is .{0,30} a buy|buy the dip|here.s why .{0,25} (is|are) (down|rising)'
    r'|stock forecast|price target .{0,12}20(2[7-9]|3\d)|top (stock|etf)s to buy'
    r'|can it climb|worth buying|undervalued|overvalued on|prediction'
    r'|\bvs\.?\b|options activity|technical analysis|chart (pattern|setup)'
    r'|best .{0,20} to buy|dividend income|retirement'
    # option contract quote pages and bare "stock price and data" stubs
    r'|\b[A-Z]{2,6}\d{6}[CP]\d{6}'
    r'|\b(Dec|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov)\s+20\d\d\s+\d+\.\d{2,3}\s+[CP]\b'
    r'|stock price and data|interactive stock chart|interactive chart'
    r'|dividend history|historical data|financial summary)',
    re.I,
)

# Optional secondary terms appended to the query, e.g. "earnings" or "FDA".
EXTRA_QUERY = ['earnings', 'announces', 'stock']


def fetch(query):
    """Return parsed RSS items for a raw Google News query, retrying on rate limits."""
    global _last_call
    url = ('https://news.google.com/rss/search?q=' + urllib.parse.quote(query)
           + '&hl=en-US&gl=US&ceid=US:en')
    for attempt in range(_MAX_ATTEMPTS):
        wait = MIN_SECONDS_BETWEEN_CALLS - (time.monotonic() - _last_call)
        if wait > 0:
            time.sleep(wait)
        _last_call = time.monotonic()
        req = urllib.request.Request(url, headers={'User-Agent': USER_AGENT})
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                return ET.fromstring(resp.read())
        except urllib.error.HTTPError as exc:
            if exc.code != 429 or attempt == _MAX_ATTEMPTS - 1:
                raise
            time.sleep(5 * (attempt + 1))
    raise RuntimeError('unreachable')


def parse_pub(pub):
    """Turn 'Thu, 30 Jul 2026 20:05:00 GMT' into a date."""
    try:
        cleaned = re.sub(r'\s*\+\d{4}$|\s*GMT$', '', pub).strip()
        return date(*reversed([int(x) for x in re.findall(r'\d+', cleaned)[:3]][::-1])) \
            if False else _rfc822(cleaned)
    except Exception:
        return None


def _rfc822(text):
    from email.utils import parsedate_to_datetime
    try:
        return parsedate_to_datetime(text).date()
    except Exception:
        return None


def _source_score(name):
    low = name.lower()
    for key, score in SOURCE_SCORE.items():
        if key in low:
            return score
    return 50


def _normalize(title):
    """Collapse a title to a comparable key so syndicated copies group together."""
    t = html.unescape(title).lower()
    t = re.sub(r'\s*-\s*[^-]{3,40}$', '', t)
    t = re.sub(r'[^a-z0-9 ]', ' ', t)
    words = [w for w in t.split() if len(w) > 3]
    return ' '.join(sorted(words)[:8])


# Tickers whose symbol collides with an ordinary word, so news search needs the
# company name appended or the results are dominated by unrelated matches.
AMBIGUOUS_TICKERS = {
    'TP': 'Ticketplus',
    'IT': 'Gartner',
    'OR': 'Osisko Gold Royalties',
    'PR': 'Permian Resources',
    'CD': 'Chindata',
    'DC': 'Dakota Gold',
    'ET': 'Energy Transfer',
    'AM': 'Antero Midstream',
    'AG': 'First Majestic Silver',
    'SF': 'Stifel',
    'HR': 'Healthcare Realty',
    'PB': 'Prosperity Bancshares',
    'FOR': 'Forestar Group',
    'ALL': 'Allstate',
    'YOU': 'CLEAR Secure',
    'IQ': 'iQIYI',
    'ON': 'ON Semiconductor',
    'VC': 'Visteon',
    'UP': 'Wheels Up',
    'SO': 'Southern Company',
    'ES': 'Eversource Energy',
    'WB': 'Weibo',
}


def search(ticker, day, window=1, extra=None, noise=True):
    """Collect de-duplicated headlines around `day` for `ticker`."""
    start = day - timedelta(days=window)
    end = day + timedelta(days=window)
    # Bare tickers collide with ordinary words (TP, IT, OR, PR, CD), so use the
    # company name where the symbol is ambiguous.
    symbol = AMBIGUOUS_TICKERS.get(ticker.upper(), ticker)
    query = f'"{symbol}" stock after:{start} before:{end + timedelta(days=1)}'
    if extra:
        query += f' ({extra})'
    try:
        root = fetch(query)
    except Exception as exc:
        print(f'  fetch failed: {exc}', file=sys.stderr)
        return []

    items = []
    for item in root.findall('.//item'):
        title = html.unescape((item.findtext('title') or '').strip())
        link = (item.findtext('link') or '').strip()
        src = item.find('source')
        src_name = (src.text or '').strip() if src is not None else ''
        pub_day = _rfc822((item.findtext('pubDate') or '').strip())
        if noise and NOISE_TITLE.search(title):
            continue
        items.append({
            'day': pub_day, 'title': title, 'source': src_name,
            'score': _source_score(src_name), 'key': _normalize(title), 'link': link,
        })

    # Keep the highest-scoring copy of each distinct story.
    best = {}
    for it in items:
        key = it['key'] or it['title']
        if key not in best or it['score'] > best[key]['score']:
            best[key] = it
    ordered = sorted(best.values(), key=lambda x: (-(x['score']), x['day'] or day))
    return ordered


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('ticker')
    parser.add_argument('date', help='YYYY-MM-DD')
    parser.add_argument('--window', type=int, default=1, help='days either side')
    parser.add_argument('--extra', help='extra query term, e.g. earnings')
    parser.add_argument('--limit', type=int, default=25)
    parser.add_argument('--links', action='store_true')
    parser.add_argument('--all', action='store_true', help='keep commentary headlines too')
    args = parser.parse_args()

    try:
        day = date(*[int(x) for x in args.date.split('-')])
    except ValueError:
        print('date must be YYYY-MM-DD', file=sys.stderr)
        return 1

    results = search(args.ticker, day, args.window, args.extra, noise=not args.all)
    label = AMBIGUOUS_TICKERS.get(args.ticker.upper(), args.ticker)
    print(f'{args.ticker} ({label}) around {day} '
          f'(+/-{args.window}d): {len(results)} distinct headlines')
    for it in results[:args.limit]:
        when = it['day'].strftime('%m-%d') if it['day'] else '????-??-??'
        print(f'  {when} [{it["score"]:>3}] {it["source"][:20]:<20} {it["title"][:88]}')
        if args.links:
            print(f'         {it["link"]}')
    return 0


if __name__ == '__main__':
    sys.exit(main())