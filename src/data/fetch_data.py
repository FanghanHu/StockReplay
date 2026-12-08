"""Fetch stock data via yfinance and save as {ticker}.stock.json.

Uses hourly data for the last two years (what yfinance allows) and daily
data for dates before that, following src/data/readme.md conventions.
"""
import json
import sys
import time
from pathlib import Path

import pandas as pd
import yfinance as yf

DATA_DIR = Path(__file__).parent

# (ticker, name) pairs from the mentions table
TICKERS = [
    ("NVDA", "NVIDIA"), ("TSLA", "Tesla"), ("SPY", "SPDR S&P 500 ETF"),
    ("QQQ", "Invesco QQQ ETF"), ("MSTR", "MicroStrategy"), ("MU", "Micron"),
    ("SPCX", "SpaceX"), ("AMD", "AMD"), ("ET", "Energy Transfer"),
    ("AM", "Antero Midstream"), ("AG", "First Majestic Silver"), ("SNDK", "Sandisk"),
    ("DTE", "DTE Energy"), ("IT", "Gartner"), ("NYT", "New York Times"),
    ("CIA", "Citizens Inc"), ("META", "Meta Platforms"), ("INTC", "Intel"),
    ("GOOGL", "Alphabet (Class A)"), ("AAPL", "Apple"), ("GOOG", "Alphabet (Class C)"),
    ("IBKR", "Interactive Brokers"), ("YOU", "CLEAR Secure"), ("SOXL", "Direxion Semiconductor Bull 3X"),
    ("VOO", "Vanguard S&P 500 ETF"), ("GLP", "Global Partners LP"), ("ES", "Eversource Energy"),
    ("PB", "Prosperity Bancshares"), ("LAES", "SEALSQ"), ("CRWV", "CoreWeave"),
    ("AVGO", "Broadcom"), ("NBIS", "Nebius Group"), ("MSFT", "Microsoft"),
    ("MAGA", "Point Bridge GOP Stock Tracker ETF"), ("UP", "Wheels Up"), ("ORCL", "Oracle"),
    ("SO", "Southern Company"), ("BYND", "Beyond Meat"), ("SOXS", "Direxion Semiconductor Bear 3X"),
    ("CD", "Chindata"), ("HOOD", "Robinhood"), ("IQ", "iQIYI"), ("UI", "Ubiquiti"),
    ("OPEN", "Opendoor"), ("EU", "enCore Energy"), ("NFLX", "Netflix"),
    ("ICE", "Intercontinental Exchange"), ("TD", "Toronto-Dominion Bank"), ("ON", "ON Semiconductor"),
    ("GME", "GameStop"), ("ASTS", "AST SpaceMobile"), ("IREN", "Iris Energy"),
    ("ATS", "ATS Automation"), ("AMZN", "Amazon"), ("CBOE", "Cboe"),
    ("SMCI", "Supermicro"), ("SF", "Stifel"), ("PANW", "Palo Alto Networks"),
    ("SMH", "VanEck Semiconductor ETF"), ("FOR", "Forestar Group"), ("DC", "Dakota Gold"),
    ("LLY", "Eli Lilly"), ("ALL", "Allstate"), ("IP", "International Paper"),
    ("NOW", "ServiceNow"), ("LULU", "lululemon"), ("HR", "Healthcare Realty"),
    ("NET", "Cloudflare"), ("BE", "Bloom Energy"), ("TQQQ", "ProShares UltraPro QQQ"),
    ("RKLB", "Rocket Lab"), ("DJT", "Trump Media & Technology"), ("TP", "Ticketplus"),
    ("OR", "Osisko Gold Royalties"), ("ATR", "AptarGroup"), ("SCHD", "Schwab US Dividend Equity ETF"),
    ("RDDT", "Reddit"), ("VSXY", "Victoria's Secret"), ("CME", "CME Group"),
    ("PSA", "Public Storage"), ("ULTA", "Ulta Beauty"), ("WH", "Wyndham Hotels & Resorts"),
    ("WEN", "Wendy's"), ("CRWD", "CrowdStrike"), ("NOK", "Nokia"), ("JD", "JD.com"),
    ("ANY", "Sphere 3D"), ("PST", "UltraShort 7-10 Year Treasury ETF"), ("FCF", "First Commonwealth Financial"),
    ("RBLX", "Roblox"), ("CMPS", "COMPASS Pathways"), ("DRTS", "Alpha Tau Medical"),
    ("PR", "Permian Resources"), ("RR", "Richtech Robotics"), ("LOT", "Lotus Technology"),
    ("COST", "Costco"), ("HAS", "Hasbro"), ("UNH", "UnitedHealth"), ("WB", "Weibo"),
    ("VC", "Visteon"),
]


def record_from_row(idx, row):
    """Convert a yfinance row to the repo's JSON record format."""
    # Convert the bar's exchange-local timestamp to UTC ISO format.
    utc = idx.tz_convert("UTC")
    return {
        "time": utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "Open": round(float(row["Open"]), 2),
        "High": round(float(row["High"]), 2),
        "Low": round(float(row["Low"]), 2),
        "Close": round(float(row["Close"]), 2),
        "Volume": int(row["Volume"]),
    }


def fetch_ticker(ticker):
    """Fetch hourly (last 2 years) + daily (earlier) data for a ticker."""
    hourly = yf.Ticker(ticker).history(period="2y", interval="1h")
    daily = yf.Ticker(ticker).history(period="max", interval="1d")
    if len(daily) == 0:
        raise ValueError("no data")
    # Daily rows before the hourly window start; hourly covers the rest.
    daily_cutoff = hourly.index.min() if len(hourly) else daily.index.min()
    records = [record_from_row(idx, row) for idx, row in zip(daily.index, daily.to_records())]
    if len(hourly):
        records += [record_from_row(idx, row) for idx, row in zip(hourly.index, hourly.to_records())]
    return records


def main():
    ok, failed = [], []
    for ticker, name in TICKERS:
        try:
            records = fetch_ticker(ticker)
            path = DATA_DIR / f"{ticker}.stock.json"
            with open(path, "w") as f:
                json.dump(records, f, indent=2)
            ok.append((ticker, len(records)))
        except Exception as e:
            failed.append((ticker, str(e)))
        time.sleep(0.5)  # politeness delay between requests
    print(f"Saved {len(ok)} tickers:")
    for ticker, count in ok:
        print(f"  {ticker}: {count} records")
    print(f"Failed {len(failed)} tickers:")
    for ticker, err in failed:
        print(f"  {ticker}: {err}")


if __name__ == "__main__":
    main()