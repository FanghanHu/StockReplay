# Stock Replay
Simulation game. vue.js. E-chart.js. TypeScript. Test oriented development.

## Conventions
- Keep related components grouped in a folder.
- Create readme.md for new folders to explain the contents.
- Use 4 space Tabs instead of spaces for indentation

## Workflow
- Do not commit changes
- Don't add new dependencies without asking first.
- If requirements are ambiguous, ask before writing a lot of code.
- Reuse existing helper scripts instead of writing new ones. Before creating any
  script, check `tools/readme.md` for an existing tool that covers the need
  (`tools/source_lookup.py` covers SEC EDGAR, Wayback Machine, and news queries).
  If a query needs something no script supports, extend the existing script with a
  flag rather than creating a new one-off script.
- For gathering events data
    - Gathering event data is a huge task, expect to do the work across multiple sessions
    - Work on one stock at a time, search for events related to it one day at a time, starting from the most recent date.
    - Ignore small events, record only events that effect the market.
    - save the gathered events into file as soon as you get them, do not keep a lot of events in memory or in context.
    - Write a log file in the `/src/data` folder, call it `events.log`, log a line when a date for a stock has been researched. So progress can be tracked, and work can be resumed after interruption.