const DAY = 86_400_000;

// Sorts the lists' own section names into a few shared categories.
const CATEGORIES = [
  ['AI', /\bai\b|machine learning|vibe|data science/i],
  ['Cloud', /cloud|infrastructure/i],
  ['Developer tools', /develop|\bide\b|coding|security|database|domains|web/i],
  ['Design', /design|creative|audio|video editing/i],
  ['Music & streaming', /entertainment|music|stream/i],
  ['Learning', /learn|education|course|resource/i],
  ['Productivity', /productiv|collaborat|software/i],
  ['Devices', /hardware|electronic/i],
  ['Travel', /travel|transport/i],
  ['Food', /food|dining/i],
  ['Fitness', /fitness|health/i],
  ['Money', /financ|bank/i],
  ['Shopping', /retail|shopping|lifestyle/i],
];
export const category = section => CATEGORIES.find(([, re]) => re.test(section))?.[0] ?? 'Other';

export function kindOf(text) {
  if (/\d\s?%\s?off|discount|half[- ]price|\bsave\b|student (rate|price|pricing|plan)|reduced|cheaper|cash ?back/i.test(text)) return 'discount';
  if (/\bfree\b|credits?\b|no cost|complimentary|no charge/i.test(text)) return 'free';
  return null;
}
export const forEveryone = text => /free (plan|tier|forever|for everyone|for all)|open to all|anyone can|always[- ]free|free for personal/i.test(text);

// Keys that identify the same offer across lists: its link and its name.
const LOCALE = /^\/[a-z]{2}(-[a-z]{2})?(?=\/)/i;
export function urlKey(url) {
  try {
    const u = new URL(url);
    return 'u:' + u.hostname.replace(/^www\./, '') + u.pathname.replace(LOCALE, '').replace(/\/+$/, '').toLowerCase();
  } catch { return null; }
}
export const nameKey = name => 'n:' + name.toLowerCase()
  .replace(/\(.*?\)/g, '')
  .replace(/\b(for|the)\b|\b(students?|education(al)?|edu|discount|plan|pack|program(me)?|offer|license|version|academic)\b/g, '')
  .replace(/[^a-z0-9]/g, '');

// Joins entries from all lists into offers, reusing earlier ids so that an offer which
// gains another list's entry doesn't count as new. Returns { offers, added }.
export function mergeOffers(db, entries, now) {
  // A link that several different offers share (like the GitHub Student Pack page) is not a key.
  // A hub page that many offers link to (the GitHub Student Pack, UNiDAYS...) is not a key.
  // Known hubs always count; otherwise a link one list uses for 3+ different offers.
  const HUBS = /^u:(education\.github\.com\/pack|myunidays\.com|studentbeans\.com|services\.sheerid\.com|isic\.org)/;
  const namesAt = new Map();
  for (const e of entries) {
    const where = `${e.source}|${urlKey(e.url)}`;
    namesAt.set(where, (namesAt.get(where) ?? new Set()).add(nameKey(e.name)));
  }
  const shared = new Set(entries.map(e => urlKey(e.url))
    .filter(k => HUBS.test(k) || [...namesAt].some(([where, names]) => where.endsWith(`|${k}`) && names.size >= 3)));
  const keysOf = e => [nameKey(e.name), urlKey(e.url)].filter(k => k && k !== 'n:' && !shared.has(k));

  // Group entries that share any key.
  const groups = [];
  const byKey = new Map();
  for (const e of entries) {
    const hits = [...new Set(keysOf(e).map(k => byKey.get(k)).filter(Boolean))];
    let g = hits[0] ?? { entries: [], keys: new Set() };
    if (!hits.length) groups.push(g);
    for (const other of hits.slice(1)) {
      g.entries.push(...other.entries);
      other.keys.forEach(k => g.keys.add(k));
      groups.splice(groups.indexOf(other), 1);
    }
    g.entries.push(e);
    keysOf(e).forEach(k => g.keys.add(k));
    g.keys.forEach(k => byKey.set(k, g));
  }

  const oldByKey = new Map();
  for (const o of Object.values(db.offers)) for (const k of o.keys) oldByKey.set(k, o);
  const firstRun = !Object.keys(db.offers).length;
  const added = [];
  const next = {};
  for (const g of groups) {
    const keys = [...g.keys].sort();
    const old = keys.map(k => oldByKey.get(k)).find(Boolean);
    const best = g.entries.reduce((a, b) => (b.description.length > a.description.length ? b : a));
    const text = g.entries.map(e => `${e.name} ${e.description}`).join(' ');
    const explicitKind = g.entries.find(e => e.kind)?.kind;
    const explicitWho = g.entries.find(e => e.student !== undefined)?.student;
    const id = old?.id ?? keys[0] ?? `x:${best.name}`;
    if (next[id]) continue;
    next[id] = {
      id, keys,
      name: g.entries.reduce((a, b) => (b.name.length < a.name.length ? b : a)).name,
      url: best.url, description: best.description,
      category: category(best.section),
      kind: explicitKind ?? kindOf(text),
      student: explicitWho ?? !forEveryone(text),
      lists: [...new Set(g.entries.map(e => e.source))].sort(),
      firstSeen: old?.firstSeen ?? now,
      baseline: old ? old.baseline : firstRun,
    };
    if (!old && !firstRun) added.push(next[id]);
  }

  // Offers no list mentions any more stay for 30 days, so a brief removal isn't re-announced.
  const nextKeys = new Set(Object.values(next).flatMap(o => o.keys));
  for (const o of Object.values(db.offers)) {
    if (next[o.id] || o.keys.some(k => nextKeys.has(k))) continue;
    const gone = o.gone ?? now;
    if (now - gone < 30 * DAY) next[o.id] = { ...o, gone };
  }
  return { offers: next, added };
}
