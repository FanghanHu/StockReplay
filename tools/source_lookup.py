"""Look up external sources for event research from one place, so no new probe
script is needed for each query.

Covers the three sources the research workflow draws on:

- `edgar`  SEC EDGAR full-text search, filing listings, and filing text
           (efts.sec.gov / www.sec.gov).
- `wayback` Wayback Machine CDX queries for finding archived captures of a URL
           (web.archive.org/cdx/search/cdx).
- `news`   Google News RSS headlines around a date. For the main ticker/date
           research loop prefer `research_events.py`; this is the lighter-weight
           variant for ad-hoc source hunting and arbitrary queries.

Usage:
    # SEC EDGAR full-text search (any company, date-bounded)
    python tools/source_lookup.py edgar "antitrust" --from 2019-01-01 --to 2020-01-01
    python tools/source_lookup.py edgar "guidance" --cik 1018724 --forms 8-K

    # List the files in a filing and print one of them
    python tools/source_lookup.py edgar-list 0000320193 0000320193-20-000123
    python tools/source_lookup.py edgar-doc 0000320193 0000320193-20-000123 000123.txt

    # Wayback Machine: which snapshots exist for a URL in a window
    python tools/source_lookup.py wayback apple.com/news --from 2019-12-01 --to 2021-06-01

    # News headlines for an arbitrary query
    python tools/source_lookup.py news "apple silicon" --from 2020-11-01 --to 2020-12-01

Every subcommand accepts --limit and --raw; --raw prints the untouched response
so results can be piped into other tooling without a new script.
"""
import argparse
import gzip
import html
import io
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
import xml.etree.ElementTree as ET

USER_AGENT = 'StockReplay research (contact: research@example.com)'
_TIMEOUT = 90
_MAX_ATTEMPTS = 4

# Asset/parameter noise that never matters when scanning Wayback captures.
_WAYBACK_SKIP = ('utm', 'favicon', '.jpg', '.jpeg', '.png', '.gif', '.svg',
                 '.ico', '.css', '.js', '.woff', '.webp', '.mp4')


def get(url, binary=False, timeout=_TIMEOUT):
    """Fetch a URL with gzip handling and retries on transient failures."""
    req = urllib.request.Request(url, headers={'User-Agent': USER_AGENT,
                                               'Accept-Encoding': 'gzip, deflate'})
    last = None
    for attempt in range(_MAX_ATTEMPTS):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                data = resp.read()
                if data[:2] == b'\x1f\x8b':
                    data = gzip.decompress(data)
                return data if binary else data.decode('utf-8', 'replace')
        except urllib.error.HTTPError as exc:
            if exc.code in (429, 500, 502, 503, 504) and attempt < _MAX_ATTEMPTS - 1:
                last = exc
                time.sleep(4 * (attempt + 1))
                continue
            raise
        except Exception as exc:
            if attempt < _MAX_ATTEMPTS - 1:
                last = exc
                time.sleep(4 * (attempt + 1))
                continue
            raise
    raise last  # pragma: no cover


def _date(value):
    """Normalize YYYY-MM-DD or YYYYMMDD to YYYY-MM-DD (SEC EDGAR's format).

    The Wayback subcommand converts to YYYYMMDD on the way out, since that is
    what the CDX API expects.
    """
    digits = re.sub(r'\D', '', value or '')
    if len(digits) != 8:
        raise argparse.ArgumentTypeError(f'not a date (want YYYY-MM-DD): {value!r}')
    return f'{digits[0:4]}-{digits[4:6]}-{digits[6:8]}'


def _wayback_date(value):
    """YYYY-MM-DD or YYYYMMDD to the YYYYMMDD the CDX API expects."""
    return re.sub(r'\D', '', value or '')


def _strip_tags(text):
    text = re.sub(r'<[^>]+>', ' ', text)
    text = text.replace('&nbsp;', ' ').replace('&#160;', ' ')
    return re.sub(r'[ \t\xa0]+', ' ', text)


# --- SEC EDGAR ---------------------------------------------------------------

def edgar_fts(query, start=None, end=None, forms=None, cik=None, limit=25):
    params = {'q': query}
    if start:
        params['startdt'] = start
    if end:
        params['enddt'] = end
    if forms:
        params['forms'] = forms
    if cik:
        params['ciks'] = cik
    url = 'https://efts.sec.gov/LATEST/search-index?' + urllib.parse.urlencode(params)
    return json.loads(get(url))


def edgar_listing(cik, accession):
    """Return [(filename, size)] for a filing's directory."""
    padded = str(cik).zfill(10)
    acc = accession.replace('-', '')
    base = f'https://www.sec.gov/Archives/edgar/data/{padded}/{acc}/'
    try:
        index = json.loads(get(base + 'index.json'))
        return [(it['name'], it.get('size')) for it in index['directory']['item']]
    except Exception:
        raw = get(base)
        return [(m, '') for m in re.findall(r'href="([^"]+\.(?:txt|htm|html|pdf))"', raw)]


def edgar_doc_text(cik, accession, name, limit=4000):
    """Fetch a filing document as plain text; .zip archives are extracted."""
    padded = str(cik).zfill(10)
    acc = accession.replace('-', '')
    raw = get(f'https://www.sec.gov/Archives/edgar/data/{padded}/{acc}/{name}', binary=True)
    if name.lower().endswith('.zip'):
        archive = zipfile.ZipFile(io.BytesIO(raw))
        parts = [archive.read(n).decode('utf-8', 'replace')
                 for n in archive.namelist() if n.lower().endswith(('.txt', '.htm', '.html'))]
        text = '\n'.join(parts)
    else:
        text = raw if isinstance(raw, str) else raw.decode('utf-8', 'replace')
    text = re.sub(r'\n\s*\n+', '\n', _strip_tags(text))
    return text[:limit]


def cmd_edgar(args):
    data = edgar_fts(args.query, args.date_from, args.date_to, args.forms, args.cik)
    if args.raw:
        print(json.dumps(data, indent=2)[:args.limit * 2000])
        return 0
    if data.get('errorType'):
        print(f'EDGAR error: {data.get("errorMessage", "unknown")}', file=sys.stderr)
        return 1
    hits = data.get('hits', {}).get('hits', [])
    if not hits:
        print('(no hits)')
        return 0
    for h in hits[:args.limit]:
        s = h.get('_source', {})
        when = s.get('file_date') or s.get('filedAt', '')
        form = s.get('form') or s.get('root_forms', [''])[0]
        entity = (s.get('ciks') or [''])[0]
        acc = s.get('adsh', '')
        title = (s.get('display_names') or [''])[0]
        print(f'{when[:10]} [{form:<8}] cik={entity} acc={acc} | {title[:80]}')
    print(f'-- {len(hits)} hits total')
    return 0


def cmd_edgar_list(args):
    try:
        entries = edgar_listing(args.cik, args.accession)
    except Exception as exc:
        print(f'filing not found: {exc}', file=sys.stderr)
        return 1
    if not entries:
        print('(no files found; check the CIK and accession number)')
        return 1
    for name, size in entries:
        print(f'{name}{" " + str(size) if size else ""}')
    return 0


def cmd_edgar_doc(args):
    try:
        print(edgar_doc_text(args.cik, args.accession, args.name, args.limit))
    except Exception as exc:
        print(f'could not fetch document: {exc}', file=sys.stderr)
        return 1
    return 0


# --- Wayback Machine ---------------------------------------------------------

def wayback_cdx(url, start=None, end=None, limit=400, filt=None,
                collapse='urlkey', fl='original,timestamp'):
    params = {'url': url, 'collapse': collapse, 'limit': str(limit), 'fl': fl}
    if start:
        params['from'] = start
    if end:
        params['to'] = end
    if filt:
        params['filter'] = filt
    return get('https://web.archive.org/cdx/search/cdx?' + urllib.parse.urlencode(params),
               timeout=180)


def cmd_wayback(args):
    filt = args.filter
    if filt is None and args.ok:
        filt = 'statuscode:200'
    collapse = None if args.no_collapse else 'urlkey'
    text = wayback_cdx(args.url, _wayback_date(args.date_from) if args.date_from else None,
                       _wayback_date(args.date_to) if args.date_to else None,
                       args.limit, filt, collapse=collapse)
    if args.raw:
        print(text)
        return 0
    lines = [l for l in text.splitlines()
             if l.strip() and not any(x in l for x in _WAYBACK_SKIP)]
    if not lines:
        print('(no captures)')
        return 0
    for line in lines[:args.limit]:
        print(line[:200])
    print(f'-- {len(lines)} captures listed')
    return 0


# --- News --------------------------------------------------------------------

def news_rss(query):
    url = ('https://news.google.com/rss/search?q=' + urllib.parse.quote(query)
           + '&hl=en-US&gl=US&ceid=US:en')
    return ET.fromstring(get(url))


def cmd_news(args):
    query = args.query
    if args.date_from:
        query += f' after:{args.date_from}'
    if args.date_to:
        query += f' before:{args.date_to}'
    root = news_rss(query)
    items = []
    for item in root.findall('.//item'):
        title = html.unescape((item.findtext('title') or '').strip())
        src = item.find('source')
        src_name = (src.text or '').strip() if src is not None else ''
        pub = (item.findtext('pubDate') or '').strip()
        items.append((pub[:22], src_name, title))
    if not items:
        print('(no headlines)')
        return 0
    for pub, src_name, title in items[:args.limit]:
        print(f'{pub:<24} {src_name[:22]:<22} {title[:96]}')
    print(f'-- {len(items)} headlines')
    return 0


# --- CLI ---------------------------------------------------------------------

def build_parser():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0],
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest='cmd', required=True)

    def add_common(p, date_args=True):
        if date_args:
            p.add_argument('--from', dest='date_from', type=_date, metavar='YYYY-MM-DD')
            p.add_argument('--to', dest='date_to', type=_date, metavar='YYYY-MM-DD')
        p.add_argument('--limit', type=int, default=25)
        p.add_argument('--raw', action='store_true', help='print the untouched response')

    p = sub.add_parser('edgar', help='SEC EDGAR full-text search')
    p.add_argument('query')
    p.add_argument('--cik', help='restrict to one company (10-digit CIK)')
    p.add_argument('--forms', help='comma-separated form types, e.g. 8-K,10-Q')
    add_common(p)
    p.set_defaults(func=cmd_edgar)

    p = sub.add_parser('edgar-list', help='list files in an EDGAR filing')
    p.add_argument('cik')
    p.add_argument('accession', help='accession number, dashes optional')
    add_common(p, date_args=False)
    p.set_defaults(func=cmd_edgar_list)

    p = sub.add_parser('edgar-doc', help='print text of one filing document')
    p.add_argument('cik')
    p.add_argument('accession')
    p.add_argument('name', help='file name inside the filing, from edgar-list')
    add_common(p, date_args=False)
    p.set_defaults(func=cmd_edgar_doc)

    p = sub.add_parser('wayback', help='Wayback Machine CDX capture listing')
    p.add_argument('url')
    p.add_argument('--filter', help='raw CDX filter, e.g. "original:.*press.*"')
    p.add_argument('--ok', action='store_true', help='only statuscode:200 (default filter)')
    p.add_argument('--no-collapse', action='store_true', help='list every capture, not one per urlkey')
    add_common(p)
    p.set_defaults(func=cmd_wayback)

    p = sub.add_parser('news', help='Google News RSS headlines for a query')
    p.add_argument('query')
    add_common(p)
    p.set_defaults(func=cmd_news)
    return parser


def main(argv=None):
    args = build_parser().parse_args(argv)
    return args.func(args)


if __name__ == '__main__':
    sys.exit(main())