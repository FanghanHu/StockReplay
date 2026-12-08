## this folder contains historical stock data and event data stored in the json format

stock files are named as {stockName}.stock.json, and event files are named as {stockName}.events.json

### stock data stores these data points (data is in 1 hour intervals for after 2024-12-09, then daily for dates before that)
- time: the time bar's starting time in UTC ISO format.
- High: hightest traded price
- Low: lowest traded price
- Open: first traded price
- Close: last traded price
- Volumn: Total number of shares traded

### event data stores these data points:
- time: the date and time when the event is first published by news/media
- Title: the headline of the event
- summary: a short summary of the event, no longer than 300 words.
- importance: either low, medium, high or critical
- links: an array of news posts featuring this event.

## instructions for populating the data
Use yfinance python library to pull data. Get the hourly data for last two years (what the API allows), then daily data for any dates before that.