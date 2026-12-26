---
name: check-tracker
description: Check that the Captain Arctic tracker works and find out why a position is old, the weather is missing or a GitHub Actions run failed. Also verifies the BarentsWatch keys. Use for "is it still working?", a failure e-mail, or stale data.
---

# Check the tracker

```sh
date -u
base=https://raw.githubusercontent.com/hrialan/captain-arctic/data
curl -s "$base/track.json" | head -40
curl -s "$base/weather.json" | grep -o '"at":[0-9]*'
curl -s 'https://api.github.com/repos/hrialan/captain-arctic/actions/workflows/collect.yml' | grep '"state"'
curl -s 'https://api.github.com/repos/hrialan/captain-arctic/actions/workflows/collect.yml/runs?per_page=10' | grep -E '"(event|conclusion|created_at)"'
```

| Observation | Meaning |
| --- | --- |
| `checked` is recent, `last` is old | The ship is out of range. Normal offshore, for days |
| `checked` is older than about 9 hours | Runs are missing. GitHub delays or skips some; check that `schedule` runs exist and that the workflow is `active` |
| Workflow `disabled_inactivity` | GitHub paused it: the owner re-enables it in the Actions tab |
| A source is `error` | Read the log of the run. One source down is tolerated, all down fails the run |
| `weather.json` is old | Open-Meteo refused the request (shared quota). After 12 hours the page asks it directly |
| `barentswatch` is `not configured` | The two Actions secrets are missing |

BarentsWatch covers Norwegian waters, Svalbard and Jan Mayen only: `ok` with 0 positions elsewhere proves that the keys work. On `HTTP 400` or `401`, the owner should check the secrets for a stray space, a truncated client id, or an API client created instead of an AIS client. Never ask for the keys in the chat.

To reproduce a collection without touching the real data, use an empty folder: `node collector/collect.mjs /tmp/check && node collector/weather.mjs /tmp/check`.

Fix only what is broken, follow the `publish` skill if code changed, and answer first with whether the tracker works.
