"""Find JSON files with syntax errors in src/data."""
import json
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "src" / "data"
bad = []
for path in sorted(DATA.glob("*.json")):
    try:
        with open(path, "r", encoding="utf-8") as f:
            json.load(f)
    except json.JSONDecodeError as e:
        bad.append((path.name, str(e)))
        print(f"BAD {path.name}: {e}")
if not bad:
    print("all json files parse OK")