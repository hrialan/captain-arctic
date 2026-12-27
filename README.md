# Where is Captain Arctic?

A live tracker for [Captain Arctic](https://selar.cc/pages/the-ship), a 70-metre polar expedition ship powered by wind and sun: position, route, weather and light on board, in English and French.

**[hrialan.github.io/captain-arctic](https://hrialan.github.io/captain-arctic/)**

![The tracker: the ship on the left, its route in the Indian Ocean on the right](.github/images/desktop.jpg)

> [!NOTE]
> This is a personal, non-commercial project born from a passion for computing and an interest in the ship. It has no official link with SELAR. Positions may be late, incomplete or wrong: do not use them for navigation.

## What it shows

- **Route**: every public position since the ship was floated out, with a replay.
- **Estimated position**: when the ship is out of range of shore antennas, where it should be if it kept its speed towards the port it announced.
- **Weather**: wind, waves and temperature for the next 48 hours, and the current wind animated on the map.
- **Scene**: a drawing of the ship under its real sky. Sun, clouds, rain, snow, swell and northern lights follow the actual conditions, and the colours of the whole page follow the sun.
- **Logbook**: departures, arrivals, outings and landmarks, deduced from the track.

It can be installed on a phone as an app, from the button under the position.

## How it works

There is no server, no build step and no runtime dependency to install.

```mermaid
flowchart LR
  AIS[AIS positions<br>Open Waters, BarentsWatch] --> Action
  Meteo[Weather<br>Open-Meteo, NOAA] --> Action
  Action[GitHub Actions<br>every hour at best] -->|track.json, weather.json| Data[(data branch)]
  Data --> Page[Static page<br>GitHub Pages]
```

1. A scheduled workflow runs `collector/collect.mjs`, which reads the public AIS positions, drops impossible ones and extends `track.json`.
2. `collector/weather.mjs` then fetches the weather where the ship is, once for all visitors, into `weather.json`.
3. Both files are committed to the `data` branch, and the page reads them from there. If the weather copy is missing or older than 12 hours, the page asks Open-Meteo directly.

The `data` branch holds the history of the voyage. Do not delete it.

| Path | Content |
| --- | --- |
| `collector/` | Scripts run by the workflow |
| `docs/` | The website, served as is by GitHub Pages |
| `docs/js/app.js` | Page logic: position, weather, map and replay |
| `docs/js/voyage.js` | Estimated position, route to the Arctic and logbook |
| `docs/js/ship.js`, `scene.js` | Drawing of the ship and its animated scene |
| `docs/js/intro.js` | Arrival from space, on the first visit. Play it again with `?intro` |
| `docs/js/weather-effects.js` | Storm, rain, snow, fog and lightning of the scene. Preview with `?demo=storm`, `thunder`, `blizzard` or `fog` |
| `docs/js/i18n.js` | English and French |
| `docs/data/` | Coastlines, glaciers and sea depths, simplified from Natural Earth, and expedition dates |
| `docs/vendor/` | MapLibre GL JS and the Familjen Grotesk font, with their licences |
| `scripts/stamp.mjs` | Fingerprints of the scripts and styles, so browsers never mix two releases |
| `scripts/expeditions.mjs` | Comparison with the calendar of SELAR |
| `scripts/screenshot.mjs` | Visual check on a computer and a phone |
| `scripts/icons.mjs` | Draws the app icons |
| `test/` | Unit tests |

## Development

Requires Node.js 22 or later, and Python 3 for the local web server.

```sh
npm test    # unit tests
npm start   # http://localhost:8000, with live data
npm run stamp   # after changing docs/style.css or docs/js/, before committing
```

`node scripts/expeditions.mjs` compares `docs/data/expeditions.json` with the calendar published by SELAR, and updates it with `--write`.

### Maintenance with Claude Code

Recurring tasks are described as [skills](.claude/skills): `/update-expeditions`, `/update-route`, `/check-tracker` and `/publish`.

## Setting up your own copy

1. Change the ship in `collector/collect.mjs` and `TRACK_URL` in `docs/js/app.js`. The likely route in `docs/js/voyage.js` is specific to this voyage.
2. In Settings > Pages, deploy from the `main` branch, folder `/docs`.
3. Optional, for Norway and Svalbard: create an AIS client on [BarentsWatch](https://www.barentswatch.no/minside/) and store it in the `BARENTSWATCH_CLIENT_ID` and `BARENTSWATCH_CLIENT_SECRET` Actions secrets.

## Limits

- Shore antennas do not reach the open ocean, so the ship can stay silent for days.
- Only the next port is announced by the ship. The rest of the route to Tromsø is a guess.
- The drawing of the ship is an illustration, not a plan.

## Data sources

| Data | Source |
| --- | --- |
| Positions | [Open Waters AIS](https://openwaters.io/ais/) (non-commercial use) and [AISHub](https://www.aishub.net) contributors. Data delivered by [BarentsWatch](https://www.barentswatch.no) (NLOD) |
| Weather and waves | [Open-Meteo](https://open-meteo.com/) (CC BY 4.0) |
| Geomagnetic activity | [NOAA SWPC](https://www.swpc.noaa.gov/) |
| Land, glaciers and depths | [Natural Earth](https://www.naturalearthdata.com/), simplified. Depths are uniform beyond 84.4° N |
| Expedition dates | [SELAR](https://selar.cc/pages/the-expeditions) |

## Licence

The code is released under the [MIT licence](LICENSE). Files in `docs/vendor/` and the data listed above keep their own licences, and the name and livery of the ship belong to their owners.

## Contact

Ideas and corrections are welcome in the [issues](https://github.com/hrialan/captain-arctic/issues) or at [captain-arctic@hri.simplelogin.com](mailto:captain-arctic@hri.simplelogin.com).
