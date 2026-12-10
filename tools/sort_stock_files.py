"""Re-sort stock data files in place, preserving compact JSON formatting."""
import json
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "src" / "data"
changed = 0
for path in sorted(DATA.glob("*.stock.json")):
    with open(path, "r", encoding="utf-8") as f:
        rows = json.load(f)
    merged = {}
    for row in rows:
        merged[row["time"]] = row
    sorted_rows = [merged[t] for t in sorted(merged)]
    if sorted_rows != rows:
        tmp = path.with_suffix(".json.tmp")
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(sorted_rows, f)
        tmp.replace(path)
        changed += 1
        print(f"sorted {path.name}: {len(rows)} -> {len(sorted_rows)} rows")
print(f"done, {changed} files changed")
