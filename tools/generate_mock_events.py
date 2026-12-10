"""Generate clearly-labeled MOCK event files for a handful of tickers.

Real events will replace these later. The output follows the event schema in
src/data/readme.md: time (UTC ISO), Title, summary (<= 300 words), importance
(low|medium|high|critical), links (array). Events are derived from actual price
action in the stock files so they line up with the data, but every title and
summary is explicitly marked as mock content.
"""
import json
import random
import zlib
from datetime import datetime
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "src" / "data"

# Tickers that get mock events for now; expand later when real data arrives.
TICKERS = ["AAPL", "AMD", "GOOGL", "META", "MSFT", "NVDA", "SPY", "TSLA"]

IMPORTANCES = ["low", "medium", "high", "critical"]

TITLES = [
    "Company announces quarterly earnings beat",
    "Analysts raise price target after strong results",
    "Company unveils new product line",
    "Regulators open review of industry practices",
    "CEO comments on market outlook at conference",
    "Company announces partnership expansion",
    "Short interest shifts as traders reposition",
    "Company files updated guidance for next quarter",
    "Sector-wide selloff impacts shares",
    "Institutional investors increase exposure",
    "Company details cost-reduction program",
    "Product recall announced for legacy line",
    "Board approves additional buyback authorization",
    "Management restructuring reported by outlets",
    "Supply chain constraints ease, production ramps",
]

SUMMARIES = [
    "This is placeholder mock content generated for development. Real news events will replace this file. The simulated summary describes a hypothetical development that moved the stock, written only to exercise the event feed UI.",
    "Mock event: hypothetical headline used to test event rendering, tooltips, and filtering. It contains no real news and should not be interpreted as financial information.",
    "Development placeholder. When real event data is populated, this summary will be replaced with a concise report of what happened, why it mattered, and how the market reacted.",
    "Sample text for the event card layout. The real implementation will pull summaries from news coverage within the 300-word limit described in the data readme.",
]


def pick_links(rng: random.Random, when: datetime) -> list[str]:
    day = when.strftime("%Y/%m/%d")
    return [
        f"https://example.com/mock-news/{day.lower().replace('/', '-')}/{rng.randint(1000, 9999)}",
        f"https://example.org/sample/{rng.randint(10000, 99999)}",
    ]


def generate_for(ticker: str, rows: list[dict], rng: random.Random) -> list[dict]:
    """Create ~8-14 mock events spread across the most volatile stretches of data."""
    # Find days with the largest absolute close-to-close moves.
    moves = []
    for i in range(1, len(rows)):
        prev_close = rows[i - 1]["Close"]
        close = rows[i]["Close"]
        if prev_close <= 0:
            continue
        change = abs(close - prev_close) / prev_close
        moves.append((change, i))
    moves.sort(reverse=True)

    # Take up to 12 distinct days, spread out by skipping neighboring indices.
    chosen = []
    for change, idx in moves:
        if change < 0.02:
            break
        if all(abs(idx - c) > 5 for c in chosen):
            chosen.append(idx)
        if len(chosen) >= 12:
            break

    events = []
    for idx in sorted(chosen):
        when = datetime.fromisoformat(rows[idx]["time"].replace("Z", "+00:00"))
        importance = IMPORTANCES[min(int(rng.random() * 4), 3)]
        events.append({
            "time": when.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "Title": f"[MOCK] {rng.choice(TITLES)}",
            "summary": rng.choice(SUMMARIES),
            "importance": importance,
            "links": pick_links(rng, when),
        })
    events.sort(key=lambda e: e["time"])
    return events


def main():
    for ticker in TICKERS:
        path = DATA / f"{ticker}.stock.json"
        if not path.exists():
            print(f"skip {ticker}: no stock file")
            continue
        with open(path, "r", encoding="utf-8") as f:
            rows = json.load(f)
        # zlib.crc32 is stable across runs; Python's hash() is salted per process.
        rng = random.Random(zlib.crc32(ticker.encode("utf-8")))
        events = generate_for(ticker, rows, rng)
        out = DATA / f"{ticker}.events.json"
        with open(out, "w", encoding="utf-8") as f:
            json.dump(events, f, indent=2)
        print(f"{ticker}: {len(events)} mock events -> {out.name}")


if __name__ == "__main__":
    main()