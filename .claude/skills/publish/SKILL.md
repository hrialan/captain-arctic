---
name: publish
description: Test, check visually and put online a change to the Captain Arctic site. Use after any edit to docs/, collector/ or scripts/, or when asked to deploy.
---

# Publish a change

1. Run `npm run stamp` if `docs/style.css` or `docs/js/` changed. It prevents browsers from mixing files of two releases.
2. Run `npm test`. Fix failures instead of skipping them.
3. Look at the result:
   ```sh
   python3 -m http.server -d docs 8000 & server=$!; sleep 1
   node scripts/screenshot.mjs /tmp; kill $server
   ```
   Open `computer.png` and `phone.png`, and the `-full` versions for changes lower on the page. No error, no overflow, no text cut or overlapping, both languages complete.
4. `git pull --ff-only`, commit in English with a message saying what changes for the visitor, and push to `main`. If the session is not allowed to push there, push its branch and say so.
5. GitHub Pages takes about a minute. Check the live site with `node scripts/screenshot.mjs /tmp https://hrialan.github.io/captain-arctic/`.

If the ship drawing changed, run `node scripts/icons.mjs` too. Report what was checked and what was not.
