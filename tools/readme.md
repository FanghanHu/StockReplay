# tools

Helper scripts used while developing Stock Replay. They are not part of the app bundle.

- `validate_data.py` — validates every `src/data/*.stock.json` against the schema documented in `src/data/readme.md`: required keys (`time`, `Open`, `High`, `Low`, `Close`, `Volume`), strictly ascending and unique times, numeric OHLCV values, `High >= Low`, non-negative volume. Run with `python tools/validate_data.py`.
- `check_json.py` — verifies every JSON file in `src/data` parses as strict JSON (bundlers reject `NaN`, which is why `repair_nan.py` exists).
- `repair_nan.py` — replaces `NaN` OHLCV values (emitted by yfinance for halted/missing bars) with the previous row's close, since `NaN` is invalid JSON.
- `sort_stock_files.py` — re-sorts `src/data/*.stock.json` rows by time in place. The original daily+hourly pulls were concatenated as two ascending blocks, so rows were grouped instead of fully sorted; the engine requires one ascending timeline. Output is compact JSON.
- `generate_mock_events.py` — generates clearly-labeled mock `*.events.json` files (per the schema in `src/data/readme.md`) for a set of tickers. Real events will replace these later.