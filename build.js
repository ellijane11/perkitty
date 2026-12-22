// Checks every list and writes dist/: index.html with the offers inside, and data.json,
// which the next build reads to know which offers are new. SITE_URL, when set, is the
// live site whose data.json to read; otherwise the last local build is used.
import fs from 'node:fs';
import path from 'node:path';
import { LISTS, fetchList } from './sources.js';
import { mergeOffers } from './logic.js';

const ROOT = import.meta.dirname;
const DIST = path.join(ROOT, 'dist');
let db = { offers: {}, lists: {} };

if (process.env.SITE_URL) {
  const res = await fetch(`${process.env.SITE_URL.replace(/\/$/, '')}/data.json?t=${Date.now()}`, { signal: AbortSignal.timeout(30_000) });
  if (res.ok) db = await res.json();
  else if (res.status !== 404) throw new Error(`Could not read the live data: HTTP ${res.status}`);
} else if (fs.existsSync(path.join(DIST, 'data.json'))) {
  db = JSON.parse(fs.readFileSync(path.join(DIST, 'data.json'), 'utf8'));
}

const now = Date.now();
const entries = [];
const freshLists = new Set(LISTS.filter(l => !db.lists[l.name]).map(l => l.name));
for (const list of LISTS) {
  const previous = db.lists[list.name];
  try {
    const items = await fetchList(list);
    entries.push(...items);
    db.lists[list.name] = { ok: true, count: items.length, url: `https://github.com/${list.repo}` };
    console.log(`  ${list.name}: ${items.length}`);
  } catch (err) {
    db.lists[list.name] = { ...previous, ok: false, error: err.message, url: `https://github.com/${list.repo}` };
    console.log(`  ${list.name}: failed (${err.message})`);
  }
}
if (!Object.values(db.lists).some(l => l.ok)) throw new Error('Every list failed, so nothing was changed');

// Keep offers from a list that failed this time, rather than treating them as removed.
const failed = new Set(LISTS.filter(l => !db.lists[l.name].ok).map(l => l.name));
const kept = Object.values(db.offers).filter(o => o.lists.some(l => failed.has(l)));
const { offers, added } = mergeOffers(db, entries, now, freshLists);
for (const o of kept) if (!offers[o.id]) offers[o.id] = o;
db = { updated: now, lists: db.lists, offers };

fs.mkdirSync(DIST, { recursive: true });
fs.writeFileSync(path.join(DIST, 'data.json'), JSON.stringify(db));
const page = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const inline = JSON.stringify(db).replace(/</g, '\\u003c');
fs.writeFileSync(path.join(DIST, 'index.html'), page.replace('"__DATA__"', () => inline));
console.log(`${Object.keys(offers).length} offers, ${added.length} new`);
