---
name: update-route
description: Correct the expected route of Captain Arctic (stops, ports, passages) on the map and in the journey section, from its AIS destination and what SELAR publishes. Use when the ship announces another port, takes another way, or when asked to update its trajectory.
---

# Update the expected route

The sailed track is never edited: it comes from the collector. This skill is about the dotted route ahead.

## 1. Gather evidence

- Position, destination and arrival time typed by the crew:
  `curl -s https://raw.githubusercontent.com/hrialan/captain-arctic/data/track.json | head -30`
- What SELAR publishes: https://selar.cc and its pages (https://selar.cc/sitemap.xml lists them), then recent news about the ship.

Order of trust: recent positions, AIS destination, SELAR, press. Note the source and date of each fact. If nothing solid contradicts the current route, change nothing and say so. If sources disagree or a choice remains, ask.

## 2. Edit

| What | Where |
| --- | --- |
| Route, in sailing order | `CHAIN` in `docs/js/voyage.js`: `[name, lat, lon]` for a stop, `[null, lat, lon]` for a waypoint |
| Port recognised in the AIS destination | `PORTS` in `docs/js/geo.js` |
| Names on the map | `PLACES` in `docs/js/app.js` |
| Ports and landmarks of the logbook | `PLACES` and `LANDMARKS` in `docs/js/voyage.js` |
| English names | `ENGLISH` in `docs/js/i18n.js` |
| Note under the journey ("around the Cape of Good Hope, is a guess") | `docs/index.html`, both languages |
| Stops hidden or raised because labels collide | `renderJourney()` in `docs/js/app.js` |

- Names are French in the code, and identical everywhere: a port must have the same name in `CHAIN` and `PORTS`, or the estimated position disappears.
- Keep the stops already passed, so that progress stays right. The ship must be within 200 nm of the chain for the estimate, and 350 nm for the journey.
- Put waypoints off the coast. `npm test` fails if the route crosses land.
- Keep the word "guess" for whatever is not announced. If SELAR publishes the route, say so and link the source.

## 3. Check

Run `npm test`. If a test describes the old route, update it with the facts, not to silence it. In the screenshots, check that the dotted line leaves from the ship and that the stop labels do not overlap. Then follow the `publish` skill, and give the sources in the summary.

Once the ship is north, the journey section hides by itself. That is expected.
