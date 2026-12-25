"""Bulk news sweep: pull headlines in date windows, match them to project tickers,
and emit review candidates for events that are not already recorded.

Strategy (supersedes the per-ticker/per-date loop for low-impact coverage):
pull ~1000 headlines per period from Google News RSS using a market news query,
check each headline against the ticker list (company names and disambiguated
symbols), drop headlines that are already covered by an *.events.json file, and
write the rest to a review file. Nothing is written to the events files by this
script -- the review file is the working queue. Candidates carry a ``status``
field (``new`` / ``added`` / ``skip``) that the reviewing agent updates as it
works through them; re-pulling a window never clobbers reviewed statuses.

Periods are processed oldest first. Progress is tracked in
``src/data/news_sweep.log`` so the sweep can resume after interruption.

Usage:
    python tools/news_sweep.py status
    python tools/news_sweep.py pull --from 2021-12-01 --to 2022-02-01
    python tools/news_sweep.py pull --from 2021-12-01 --to 2022-02-01 --limit 30
    python tools/news_sweep.py report
"""
import argparse
import html
import json
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT, 'src', 'data')
SWEEP_LOG = os.path.join(DATA_DIR, 'news_sweep.log')
CANDIDATES_DIR = os.path.join(DATA_DIR, 'sweep_candidates')

USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
MIN_SECONDS_BETWEEN_CALLS = 2.5
_MAX_ATTEMPTS = 5
_last_call = 0.0

# Queries that together cover the ticker list. Each returns roughly a few hundred
# items per window; together they approach the ~1000-per-period target.
QUERIES = [
    'stock market news (earnings OR results OR guidance) after:DATEFROM before:DATETO',
    'S&P 500 OR Nasdaq OR Dow Jones stocks after:DATEFROM before:DATETO',
    'FDA approval OR drug trial OR pharmaceutical company after:DATEFROM before:DATETO',
    'merger OR acquisition OR takeover announced after:DATEFROM before:DATETO',
    'bank OR oil gas OR energy company news after:DATEFROM before:DATETO',
]

# Ticker symbol matching. Some symbols are common English words or have huge
# numbers of unrelated hits; those need an extra word nearby to count.
SYMBOL_RE = re.compile(r'\b([A-Z]{1,5})\b')

# Symbols that need a context word in the same headline to count.
SYMBOL_CONTEXT = {
    'ALL': r'\b(allstate|all ?state|shares|stock|earnings|NYSE)\b',
    'IT': r'\b(Gartner|IT group|shares|stock|earnings|NYSE)\b',
    'OR': r'\b(Orange|shares|stock|earnings|NYSE|royal dutch)\b',
    'SO': r'\b(Southern Company|shares|stock|earnings|NYSE|utility)\b',
    'UP': r'\b(Ultra ?Up|shares|stock|earnings|NYSE|ProShares)\b',
    'EU': r'\b(euro ?natix|shares|stock|earnings|NYSE|fund)\b',
    'ET': r'\b(Energy Transfer|shares|stock|earnings|NYSE)\b',
    'BE': r'\b(Bloom Energy|shares|stock|earnings|NYSE)\b',
    'CD': r'\b(Codere|shares|stock|earnings|NYSE)\b',
    'PB': r'\b(Prosperity|shares|stock|earnings|NYSE|Bancorp)\b',
    'PR': r'\b(Permian ?Resources|shares|stock|earnings|NYSE)\b',
    'HR': r'\b(Healthcare ?Realty|shares|stock|earnings|NYSE|REIT)\b',
    'SF': r'\b(Stifel|shares|stock|earnings|NYSE)\b',
    'PSA': r'\b(Public ?Storage|shares|stock|earnings|NYSE|REIT)\b',
    'WH': r'\b(Wyndham|shares|stock|earnings|NYSE)\b',
    'IP': r'\b(International ?Paper|shares|stock|earnings|NYSE)\b',
    'IQ': r'\b(iQor|Veeva|shares|stock|earnings|NYSE)\b',
    'ON': r'\b(on ?semiconductor|shares|stock|earnings|NASDAQ)\b',
    'WB': r'\b(Walgreens ?Boots|shares|stock|earnings|NASDAQ)\b',
    'VC': r'\b(Visteon|shares|stock|earnings|NYSE)\b',
    'DC': r'\b(Daktronics|shares|stock|earnings|NYSE)\b',
    'TS': r'',
    # Generic tickers that also need a stock-context word to avoid prose matches.
    'AAPL': r'\b(Apple|shares|stock|earnings|NASDAQ)\b',
    'A': r'\b(Agilent|shares|stock|earnings|NYSE)\b',
}

# Company names whose headlines can be matched without a ticker symbol.
# Keys are matched case-insensitively as word-boundary phrases.
# Only unambiguous names belong here; short/ambiguous symbols are handled
# through SYMBOL_RE + SYMBOL_CONTEXT instead.
COMPANY_NAMES = {
    'AMD': ['Advanced Micro Devices', 'AMD earnings', 'AMD chip'],
    'AMZN': ['Amazon.com', "Amazon's", 'Amazon Web Services'],
    'AVGO': ['Broadcom'],
    'COST': ['Costco'],
    'CRWD': ['CrowdStrike'],
    'GME': ['GameStop'],
    'GOOGL': ['Alphabet Inc', "Alphabet's", 'Google parent'],
    'GOOG': ['Alphabet Inc', "Alphabet's", 'Google parent'],
    'MU': ['Micron Technology', 'Micron stock', 'Micron earnings', "Micron's"],
    'HAS': ['Hasbro'],
    'HOOD': ['Robinhood'],
    'IBKR': ['Interactive Brokers'],
    'ICE': ['Intercontinental Exchange'],
    'INTC': ['Intel Corp', "Intel's chips", 'Intel earnings'],
    'JD': ['JD.com', "JD's"],
    'LLY': ['Eli Lilly'],
    'LULU': ['Lululemon'],
    'META': ['Meta Platforms', "Meta's", 'Facebook parent', 'Instagram', 'WhatsApp'],
    'MSFT': ['Microsoft'],
    'MSTR': ['MicroStrategy'],
    'NFLX': ['Netflix'],
    'NOK': ['Nokia'],
    'NOW': ['ServiceNow'],
    'NVDA': ['Nvidia', "Nvidia's", 'Jensen Huang'],
    'NYT': ['New York Times Co', 'New York Times Company'],
    'PANW': ['Palo Alto Networks'],
    'RBLX': ['Roblox'],
    'RDDT': ['Reddit'],
    'RKLB': ['Rocket Lab'],
    'SCHD': ['Schwab US Dividend'],
    'SMCI': ['Super Micro'],
    'SPY': ['S&P 500 ETF', 'SPDR S&P'],
    'TD': ['Toronto-Dominion', 'Toronto Dominion', 'TD Bank'],
    'TSLA': ['Tesla', "Tesla's", 'Elon Musk'],
    'ULTA': ['Ulta Beauty'],
    'UNH': ['UnitedHealth'],
    'VOO': ['Vanguard S&P'],
    'WEN': ['Wendy'],
}

# Words that, when present, confirm a business/finance context for company names.
BUSINESS_HINT = re.compile(
    r'\b(stock|shares|earnings|revenue|profit|guidance|forecast|NYSE|NASDAQ|'
    r'sells|sells|acquires|acquisition|merger|lawsuit|FDA|recall|quarter|'
    r'billion|million|percent|CEO|layoffs|beats|misses|rises|falls|surges|'
    r'tumbles|rally|selloff)\b', re.I)


def norm(text):
    return unicodedata.normalize('NFKD', html.unescape(text))


def ticker_universe():
    """Ticker -> set of price-file dates (as date objects)."""
    universe = {}
    for name in sorted(os.listdir(DATA_DIR)):
        if not name.endswith('.stock.json'):
            continue
        ticker = name[:-len('.stock.json')]
        path = os.path.join(DATA_DIR, name)
        dates = set()
        try:
            with open(path, encoding='utf-8') as fh:
                for row in json.load(fh):
                    dates.add(row['time'][:10])
        except (json.JSONDecodeError, OSError):
            continue
        universe[ticker] = dates
    return universe


def existing_events():
    """ticker -> list of (event_date, title_lower) already recorded."""
    events = {}
    for name in sorted(os.listdir(DATA_DIR)):
        if not name.endswith('.events.json'):
            continue
        ticker = name[:-len('.events.json')]
        path = os.path.join(DATA_DIR, name)
        try:
            with open(path, encoding='utf-8') as fh:
                evts = json.load(fh)
        except (json.JSONDecodeError, OSError):
            continue
        events[ticker] = [(e['time'][:10], e['Title'].lower()) for e in evts]
    return events


def fetch(query):
    url = ('https://news.google.com/rss/search?q=' + urllib.parse.quote(query)
           + '&hl=en-US&gl=US&ceid=US:en')
    global _last_call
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


def pull_window(date_from, date_to, limit):
    """Fetch headlines for a window across the query set, deduped.

    Each query is asked for up to ``limit`` items; the union is capped at
    ``limit`` unique headlines overall.
    """
    seen = set()
    items = []
    per_query = max(limit // len(QUERIES), 100)
    for template in QUERIES:
        if len(items) >= limit:
            break
        query = template.replace('DATEFROM', date_from).replace('DATETO', date_to)
        try:
            root = fetch(query)
        except Exception as exc:  # noqa: BLE001 - keep the sweep going
            print(f'  query failed: {exc}', file=sys.stderr)
            continue
        for item in root.findall('.//item')[:per_query]:
            title = norm((item.findtext('title') or '').strip())
            src = item.find('source')
            src_name = (src.text or '').strip() if src is not None else ''
            pub = (item.findtext('pubDate') or '').strip()
            key = re.sub(r'\W+', '', title.lower())[:80]
            if key in seen:
                continue
            seen.add(key)
            items.append({'pub': pub, 'source': src_name, 'title': title})
    if len(items) > limit:
        items = items[:limit]
    return items, len(items)


def match_tickers(headline, universe, events):
    """Return [(ticker, why)] for tickers this headline plausibly concerns."""
    matches = []
    text = headline
    # Company names first (strongest signal).
    for ticker, names in COMPANY_NAMES.items():
        if ticker not in universe:
            continue
        for name in names:
            if re.search(re.escape(name), text, re.I):
                matches.append((ticker, f'name:"{name}"'))
                break
    # Uppercase symbols.
    for symbol in set(SYMBOL_RE.findall(text)):
        if symbol not in universe:
            continue
        ctx = SYMBOL_CONTEXT.get(symbol)
        if ctx and not re.search(ctx, text, re.I):
            continue
        matches.append((symbol, 'symbol'))
    # Dedupe by ticker, keep first reason.
    out = {}
    for ticker, why in matches:
        out.setdefault(ticker, why)
    return list(out.items())


# Headlines that are opinion or preview pieces rather than events. The review
# pass should not have to read these.
OPINION_RE = re.compile(
    r'\b(will .{0,40} (fly or fall|soar|crash|be the next)|should you buy|'
    r'is .{0,30} a buy|buy the dip|here.s why|top .{0,20} (stocks?|picks)|'
    r'what to look for|preview:|outlook:|analysis|forecast|prediction|'
    r'best .{0,20} to buy|worth buying|undervalued|overvalued|'
    r'5 things to know|7 things|things to do|how to (invest|retire)|'
    r'stock market (today|live|updates)|market wrap|week ahead|'
    r'dives? near buy point|breakout (setup|watch)|moving average)\b',
    re.I,
)


def is_opinion(title):
    return bool(OPINION_RE.search(title))


def is_covered(ticker, pub_date, events):
    """True if an event for this ticker is already within +/-3 days of pub_date."""
    for day_offset in (-3, -2, -1, 0, 1, 2, 3):
        d = (pub_date + timedelta(days=day_offset)).isoformat()
        for evt_date, _title in events.get(ticker, []):
            if evt_date == d:
                return True
    return False


def parse_pubdate(pub):
    """Parse an RSS pubDate like 'Mon, 06 Dec 2021 14:30:00 GMT' into aware UTC."""
    pub = pub.strip()
    # Drop a trailing timezone token, then parse the first 25 characters.
    for fmt in ('%a, %d %b %Y %H:%M:%S', '%a, %d %b %Y %H:%M'):
        try:
            dt = datetime.strptime(pub[:25].strip(), fmt)
            return dt.replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    return None


def sweep(date_from, date_to, limit):
    os.makedirs(CANDIDATES_DIR, exist_ok=True)
    tag = f'{date_from}_{date_to}'
    out_path = os.path.join(CANDIDATES_DIR, f'{tag}.json')
    # Load previously reviewed statuses so re-pulls never clobber them.
    reviewed = {}
    if os.path.exists(out_path):
        with open(out_path, encoding='utf-8') as fh:
            old = json.load(fh)
        for c in old.get('candidates', []):
            key = (c['ticker'], c['title'])
            if c.get('status') in ('added', 'skip'):
                reviewed[key] = c['status']

    universe = ticker_universe()
    events = existing_events()

    print(f'pulling {tag} (target {limit})...')
    headlines, count = pull_window(date_from, date_to, limit)
    print(f'  {count} unique headlines')

    candidates = []
    for item in headlines:
        pub_dt = parse_pubdate(item['pub'])
        if pub_dt is None:
            continue
        matched = match_tickers(item['title'], universe, events)
        opinion = is_opinion(item['title'])
        for ticker, why in matched:
            # Only keep if the headline date falls inside the price history.
            if pub_dt.date().isoformat() not in universe[ticker]:
                continue
            if is_covered(ticker, pub_dt.date(), events):
                continue
            key = (ticker, item['title'])
            candidates.append({
                'ticker': ticker,
                'match': why,
                'pub': pub_dt.isoformat(),
                'source': item['source'],
                'title': item['title'],
                'opinion': opinion,
                'status': reviewed.get(key, 'new'),
            })

    with open(out_path, 'w', encoding='utf-8') as fh:
        json.dump({'window': [date_from, date_to], 'headlines': count,
                   'candidates': candidates}, fh, indent=2, ensure_ascii=False)
    with open(SWEEP_LOG, 'a', encoding='utf-8') as fh:
        fh.write(f'{date.today().isoformat()}  {date_from}..{date_to}  '
                 f'{count} headlines  {len(candidates)} candidates  '
                 f'-> {os.path.basename(out_path)}\n')
    print(f'  {len(candidates)} candidates -> {out_path}')


def status():
    if os.path.exists(SWEEP_LOG):
        with open(SWEEP_LOG, encoding='utf-8') as fh:
            print(fh.read())
    else:
        print('no sweep log yet')
    if os.path.isdir(CANDIDATES_DIR):
        files = sorted(os.listdir(CANDIDATES_DIR))
        print(f'{len(files)} candidate file(s) in {CANDIDATES_DIR}')


def report():
    if not os.path.isdir(CANDIDATES_DIR):
        print('no candidates yet')
        return
    per_ticker = {}
    opinion = 0
    total = 0
    for name in sorted(os.listdir(CANDIDATES_DIR)):
        if not name.endswith('.json'):
            continue
        with open(os.path.join(CANDIDATES_DIR, name), encoding='utf-8') as fh:
            data = json.load(fh)
        for c in data['candidates']:
            if c.get('status') != 'new':
                continue
            per_ticker.setdefault(c['ticker'], 0)
            per_ticker[c['ticker']] += 1
            total += 1
            if c.get('opinion'):
                opinion += 1
    print(f'{total} new candidates ({opinion} flagged opinion/preview)')
    for ticker in sorted(per_ticker, key=lambda t: -per_ticker[t]):
        print(f'{ticker:<6} {per_ticker[ticker]}')


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0],
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest='cmd', required=True)

    sub.add_parser('status', help='show sweep progress')
    sub.add_parser('report', help='count candidates per ticker')

    p = sub.add_parser('pull', help='pull one window and write candidates')
    p.add_argument('--from', dest='date_from', required=True, metavar='YYYY-MM-DD')
    p.add_argument('--to', dest='date_to', required=True, metavar='YYYY-MM-DD')
    p.add_argument('--limit', type=int, default=1000, help='max headlines to pull')

    args = parser.parse_args(argv)
    if args.cmd == 'status':
        status()
    elif args.cmd == 'report':
        report()
    elif args.cmd == 'pull':
        sweep(args.date_from, args.date_to, args.limit)
    return 0


if __name__ == '__main__':
    sys.exit(main())