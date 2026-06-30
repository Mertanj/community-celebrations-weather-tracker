# Community Celebrations Weather Tracker v1.

Lightweight weather monitoring dashboard for 36 event instances across 26 cities.

## Run locally

```bash
python3 server.py
```

Then open [http://127.0.0.1:8000](http://127.0.0.1:8000).

## What is included

- Read-only dashboard for exec scanning and event monitoring
- `°C / °F` toggle
- `Table View` and `Map View`
- 10-day planning strip per event
- Event-window scoring for `10:00-19:00` local time
- Free forecast comparison across:
  - Open-Meteo Best Match
  - ECMWF
  - GFS
- Official warning ingestion for US events through NWS
- Direct authority links for all countries in the seed event list

## Data files

- Seed event list: [data/events.csv](/Users/mertyilmaz/Documents/Codex/2026-06-30/request-community-celebrations-weather-tracker-what/data/events.csv)
- Cached refresh state: [data/state.json](/Users/mertyilmaz/Documents/Codex/2026-06-30/request-community-celebrations-weather-tracker-what/data/state.json)

The current CSV uses approximate city coordinates as placeholders. Replace them with your exact venue latitude/longitude values whenever you have them.

## Alfa snapshot

The current approved rollback point is saved in:

- [snapshots/alfa](/Users/mertyilmaz/Documents/Codex/2026-06-30/request-community-celebrations-weather-tracker-what/snapshots/alfa)
- [snapshots/alfa-plus](/Users/mertyilmaz/Documents/Codex/2026-06-30/request-community-celebrations-weather-tracker-what/snapshots/alfa-plus)

If a later change goes sideways, we can restore from that snapshot.

## Publishing

- GitHub Pages guide: [GITHUB_PAGES_GUIDE.md](/Users/mertyilmaz/Documents/Codex/2026-06-30/request-community-celebrations-weather-tracker-what/GITHUB_PAGES_GUIDE.md)

## API routes

- `GET /api/dashboard`
- `GET /api/events`
- `GET /api/event/:id`
- `POST /api/refresh`
