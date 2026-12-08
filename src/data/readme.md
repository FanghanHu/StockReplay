## this folder contains historical stock data and event data stored in the json format

stock files are named as {stockName}.stock.json, and event files are named as {stockName}.events.json

### stock data stores these data points in 1 hour intervals
    - time: the time bar's starting time in UTC ISO format.
    - High: hightest traded price
    - Low: lowest traded price
    - Close: last traded price
    - Volumn: Total number of shares traded

### event data stores these data points:
    - time: the date and time when the event is first published by news/media
    - Title: the headline of the event
    - summary: a short summary of the event, no longer than 300 words.
    - importance: either low, medium, high or critical
    - links: an array of news posts featuring this event.