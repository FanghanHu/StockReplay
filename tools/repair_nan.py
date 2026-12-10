"""Repair NaN values in stock data files.

yfinance sometimes emits NaN for halted/missing bars. NaN is not valid JSON,
so bundlers reject the file. This script replaces each NaN OHLCV value with
the previous row's Close (or 0 when there is no previous row), keeping the
row's time and volume intact.
"""
import json
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "src" / "data"
FIELDS = ("Open", "High", "Low", "Close", "Volume")


def repair_file(path: Path) -> int:
    text = path.read_text(encoding="utf-8")
    if "NaN" not in text:
        return 0
    rows = json.loads(text, parse_constant=lambda _: float("nan"))
    fixed = 0
    prev_close = None
    for row in rows:
        for field in FIELDS:
            value = row.get(field)
            if isinstance(value, float) and value != value:  # NaN
                if field == "Volume":
                    row[field] = 0
                elif prev_close is not None:
                    row[field] = prev_close
                else:
                    row[field] = 0
                fixed += 1
        close = row.get("Close")
        if isinstance(close, (int, float)) and close == close:
            prev_close = close
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(rows), encoding="utf-8")
    tmp.replace(path)
    return fixed


def main():
    total = 0
    for path in sorted(DATA.glob("*.stock.json")):
        n = repair_file(path)
        if n:
            print(f"{path.name}: repaired {n} NaN values")
            total += n
    print(f"done, {total} values repaired")


if __name__ == "__main__":
    main()