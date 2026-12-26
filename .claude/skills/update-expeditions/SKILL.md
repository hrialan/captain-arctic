---
name: update-expeditions
description: Update the expedition calendar of the Captain Arctic site from the dates published by SELAR (selar.cc). Use when asked to check or refresh expeditions, departures or dates.
---

# Update the expeditions

1. Run `node scripts/expeditions.mjs`. It compares `docs/data/expeditions.json` with the page of SELAR and changes nothing. `+` is new, `-` is gone; a moved date shows as both.
2. No difference: run it with `--write` only to refresh the "checked on" date, if asked.
3. Differences: run it with `--write`, then read the diff.
   - New titles come from SELAR in both languages. Fix capitals to match the other entries, and keep the existing title when the same expedition is already listed.
   - Many departures gone at once is suspicious: open the page and confirm before publishing.
4. If the first departure changed and the ship has not reached Norway yet, update `FIRST_TRIP` in `docs/js/app.js`: it feeds the countdown in "Heading for the Arctic".
5. If a place is new, add it to `PLACES` in `docs/js/app.js` (map) and in `docs/js/voyage.js` (logbook), to `PORTS` in `docs/js/geo.js` (AIS destination), and to `ENGLISH` in `docs/js/i18n.js` when its English name differs.
6. Follow the `publish` skill, then summarise what was added, moved or removed.

If the script says that the page has changed, inspect its HTML, adapt `parseCalendar()` and its test. Never guess a date.
