"""Validate stock data files against the schema in src/data/readme.md.

Checks: required keys (time/Open/High/Low/Close/Volume), ascending unique
times, numeric OHLCV values, High >= Low, and time format.
Exits non-zero and prints problems when any file fails.
"""
import json
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "src" / "data"
REQUIRED = ("time", "Open", "High", "Low", "Close", "Volume")


def validate_file(path: Path):
    problems = []
    with open(path, "r", encoding="utf-8") as f:
        rows = json.load(f)
    if not isinstance(rows, list) or not rows:
        return [f"{path.name}: not a non-empty array"]
    prev_time = ""
    for i, row in enumerate(rows):
        if not isinstance(row, dict):
            problems.append(f"{path.name}[{i}]: not an object")
            break
        missing = [k for k in REQUIRED if k not in row]
        if missing:
            problems.append(f"{path.name}[{i}]: missing keys {missing}")
            break
        t = row["time"]
        if not isinstance(t, str) or len(t) != 20 or not t.endswith("Z"):
            problems.append(f"{path.name}[{i}]: bad time {t!r}")
            break
        if t <= prev_time:
            problems.append(f"{path.name}[{i}]: time {t} not after {prev_time}")
            break
        prev_time = t
        try:
            o, h, l, c, v = (float(row[k]) for k in ("Open", "High", "Low", "Close", "Volume"))
        except (TypeError, ValueError):
            problems.append(f"{path.name}[{i}]: non-numeric OHLCV")
            break
        if h < l:
            problems.append(f"{path.name}[{i}]: High {h} < Low {l}")
        if v < 0:
            problems.append(f"{path.name}[{i}]: negative volume {v}")
    return problems


def main():
    files = sorted(DATA.glob("*.stock.json"))
    all_problems = []
    for path in files:
        all_problems.extend(validate_file(path))
        print(f"checked {path.name}", flush=True)
    if all_problems:
        print("\nPROBLEMS:")
        for p in all_problems[:200]:
            print(p)
        sys.exit(1)
    print(f"\nAll {len(files)} files OK")


if __name__ == "__main__":
    main()