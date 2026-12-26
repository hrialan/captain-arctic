// Compares docs/data/expeditions.json with the calendar published by SELAR.
// Usage: node scripts/expeditions.mjs [--write]. Without --write it only reports; exit code 2 means "different".
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SOURCE = 'https://selar.cc/pages/the-expeditions';
const file = new URL('../docs/data/expeditions.json', import.meta.url);
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&rsquo;/g, '’').replace(/'/g, '’').replace(/\s+/g, ' ').trim();
// Some titles are published in capitals.
const sentence = (s) => (s === s.toUpperCase() ? s[0] + s.slice(1).toLowerCase() : s);

/** Rows of the calendar page: { start, end, place, title }. End dates are read from the English page. */
export function parseCalendar(html) {
  return html.split('<li class="expedition-row ').slice(1).map((row) => {
    const start = /data-start="(\d{4}-\d\d-\d\d)"/.exec(row)?.[1];
    const back = /Return on\s*<strong>(\d+) (\w{3})/.exec(row);
    const title = /expedition-row__link"[^>]*>([\s\S]*?)<\/a>\s*<span[^>]*>([\s\S]*?)<\/span>/.exec(row);
    const place = title && text(title[2]).split(',')[0].replace('Tromsö', 'Tromsø');
    let end = null;
    if (start && back) {
      const month = MONTHS.indexOf(back[2].toLowerCase()) + 1;
      const year = +start.slice(0, 4) + (month < +start.slice(5, 7) ? 1 : 0);
      end = `${year}-${String(month).padStart(2, '0')}-${back[1].padStart(2, '0')}`;
    }
    return { start, end, place, title: title && sentence(text(title[1])) };
  });
}

async function calendar(path) {
  const res = await fetch(`https://selar.cc/${path}pages/the-expeditions`, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from selar.cc`);
  return parseCalendar(await res.text());
}

async function main() {
  const [english, french] = await Promise.all([calendar(''), calendar('fr/')]);
  if (!english.length || english.some((r) => !r.start || !r.end || !r.place || !r.title) || french.length !== english.length) {
    throw new Error('The page of SELAR has changed: nothing was read safely. Update parseCalendar() or edit the file by hand.');
  }
  const old = JSON.parse(readFileSync(file, 'utf8'));
  const today = new Date().toISOString().slice(0, 10);
  const key = (e) => `${e.start} ${e.end} ${e.place}`;
  const known = new Map(old.items.map((e) => [key(e), e]));
  // Titles already in the file were chosen by hand: keep them.
  const items = english.map((e, i) => known.get(key(e)) ?? { start: e.start, end: e.end, place: e.place, fr: french[i].title, en: e.title });
  const keys = new Set(items.map(key));
  const added = items.filter((e) => !known.has(key(e))), removed = old.items.filter((e) => !keys.has(key(e)) && e.end >= today);
  for (const e of added) console.log(`+ ${key(e)}  ${e.fr} / ${e.en}`);
  for (const e of removed) console.log(`- ${key(e)}  ${e.fr} / ${e.en}`);
  console.log(`${english.length} departures published, ${added.length} new, ${removed.length} gone. First: ${items[0].start}, ${items[0].place}.`);

  if (process.argv.includes('--write')) {
    items.sort((a, b) => a.start.localeCompare(b.start));
    writeFileSync(file, `{\n  "source": "${SOURCE}",\n  "checked": "${today}",\n  "items": [\n    ${items.map((e) => JSON.stringify(e)).join(',\n    ')}\n  ]\n}\n`);
    console.log('docs/data/expeditions.json written.');
  } else if (added.length || removed.length) process.exitCode = 2;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
