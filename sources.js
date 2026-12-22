// Community-kept lists of student perks on GitHub. Most are Markdown files that parseList
// reads (list items, "### [Name](link)" headings, or table rows); two India lists have their own readers.
// region 'us' marks a list that says it covers the US only.
export const LISTS = [
  { name: 'Student Developer Resources', repo: 'serithemage/awesome-student-developer-resources' },
  { name: 'Edu Perks', repo: 'sdhutchins/awesome-edu-perks', region: 'us' },
  { name: 'Student Software Deals', repo: 'couponswift/awesome-student-software-deals' },
  { name: 'Student Perks', repo: 'jhaxce/student-perks' },
  { name: 'India Student Benefits', repo: 'nx9161/india-student-benefits-catalogue', file: 'index.html', read: readIndiaCatalogue },
  { name: 'AI Offers Monitor (India)', repo: 'DhruvPatel011/AI-Offers-Monitoring', file: 'offers.json', read: readIndiaAiOffers },
];

// Sections that hold links about the list itself rather than offers.
const SKIP = /contents|categor(y|ies)$|contribut|helpful links|references|aggregator|what is|institutional|license|faculty|legend|step 0|action plan|pitfalls/i;

const plain = s => String(s ?? '')
  .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')   // links become their text
  .replace(/[*_`]+/g, '')
  .replace(/[¹²³⁴⁵⁶⁷⁸⁹⁰]+/g, '')
  .replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, '')
  .replace(/\s+/g, ' ').trim();
const LINK = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/;

export function parseList(md, source) {
  const out = [];
  const lines = md.split(/\r?\n/);
  let section = '', skip = true, table = null;
  const add = (name, url, description, extra = {}) => {
    name = plain(name);
    if (!skip && name && url && !/github\.com\/[^/]+\/[^/]+\/(blob|issues|pulls)/.test(url)) {
      out.push({ name, url, description: plain(description), section, source, ...extra });
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const heading = line.match(/^(#{2,3})\s+(.*)$/);
    if (heading) {
      table = null;
      const link = heading[2].match(LINK);
      if (heading[1] === '##' && !link) { section = plain(heading[2]); skip = SKIP.test(section); continue; }
      if (!link) continue; // a sub-heading inside a section
      // "### [Name](link)" followed by a paragraph
      const text = [];
      for (let j = i + 1; j < lines.length && !/^#/.test(lines[j]); j++) {
        if (lines[j].trim()) text.push(lines[j]);
        else if (text.length) break;
      }
      add(link[1], link[2], text.join(' '));
      continue;
    }

    const item = line.match(/^\s*[-*]\s+(.*)$/);
    if (item) {
      const marker = item[1].match(/^([\p{Extended_Pictographic}\uFE0F\s]*)\[/u);
      const link = item[1].match(LINK);
      if (!marker || !link || item[1].indexOf(link[0]) !== marker[1].length) continue;
      const student = marker[1].includes('🎓') ? true : marker[1].includes('🆓') ? false : undefined;
      add(link[1], link[2], item[1].slice(marker[1].length + link[0].length).replace(/^\s*[-–—:]\s*/, ''), student === undefined ? {} : { student });
      continue;
    }

    if (line.startsWith('|')) {
      const cells = line.split('|').slice(1, -1).map(c => c.trim());
      if (cells.every(c => /^:?-+:?$/.test(c))) continue;
      if (!table) { table = cells.map(c => plain(c).toLowerCase()); continue; }
      const col = name => cells[table.findIndex(h => h.startsWith(name))] ?? '';
      const link = line.match(LINK);
      if (!link || !col('name')) continue;
      const type = plain(col('type')).toLowerCase(), who = plain(col('role')).toLowerCase();
      const where = who.match(/\b(us|ca|uk|eu)(\/(us|ca|uk|eu))*\b/i);
      add(col('name'), link[2], [col('benefit'), col('description')].map(plain).filter(Boolean).join(' · ') + (where ? ` (${where[0].toUpperCase()} only)` : ''), {
        ...(type === 'free' || type === 'credit' ? { kind: 'free' } : type === 'discount' ? { kind: 'discount' } : {}),
        ...(who.includes('open to all') ? { student: false } : who.includes('student') ? { student: true } : {}),
      });
    } else table = null;
  }
  return out;
}

// India Student Benefits keeps its offers as JavaScript arrays inside its page.
function jsArray(text, name) {
  const start = text.search(new RegExp(`var\\s+${name}\\s*=\\s*\\[`));
  if (start < 0) return [];
  const open = text.indexOf('[', start);
  let depth = 0, quote = null;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") quote = c;
    else if (c === '[') depth++;
    else if (c === ']' && --depth === 0) return JSON.parse(text.slice(open, i + 1));
  }
  return [];
}

export function readIndiaCatalogue(html, source) {
  const out = [];
  for (const group of ['DIRECT', 'UNIDAYS', 'BEANS', 'ISIC']) {
    for (const o of jsArray(html, group)) {
      const [brand, title] = o.brand ? [o.brand, o.offer] : String(o.name).split(/\s+—\s+/);
      const url = o.url ?? (group === 'ISIC' ? 'https://www.isic.co.in/' : null);
      if (!brand || !url) continue;
      out.push({
        name: plain(brand), url, source, section: o.ourCat ?? '', region: 'india', student: true,
        description: plain([title && title !== o.offer ? title : '', o.offer].filter(Boolean).join(': ')),
        steps: (o.steps ?? []).map(plain).slice(0, 4),
        // UNiDAYS and Student Beans list several offers per brand, so the offer text is part of its identity.
        keyName: o.brand ? `${o.brand} ${o.offer}` : brand,
      });
    }
  }
  return out;
}

const INDIA = { 'Confirmed India': 'india', 'Global (supported markets)': 'worldwide', 'Outside India': 'elsewhere' };
export function readIndiaAiOffers(json, source, now = Date.now()) {
  return JSON.parse(json)
    .filter(o => o.availability !== 'closed')
    .map(o => {
      const deadline = /^\d{4}-\d\d-\d\d$/.test(o.claimDeadline ?? '') ? o.claimDeadline : null;
      return {
        name: plain(o.title), url: o.claim || o.source, source, section: /canva|adobe/i.test(o.provider) ? 'Design' : 'AI',
        description: plain([o.benefit, o.price && `(${o.price})`, o.eligibility].filter(Boolean).join(' ')),
        region: INDIA[o.india] ?? 'unknown', student: /student/i.test(`${o.title} ${o.eligibility}`), deadline,
        kind: /free/i.test(o.price ?? '') ? 'free' : undefined,
      };
    })
    .filter(o => o.url && !(o.deadline && Date.parse(`${o.deadline}T23:59:59+05:30`) < now));
}

export async function fetchList(list) {
  const res = await fetch(`https://raw.githubusercontent.com/${list.repo}/HEAD/${list.file ?? 'README.md'}`, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const items = (list.read ?? parseList)(await res.text(), list.name)
    .map(e => (list.region && !e.region ? { ...e, listRegion: list.region } : e));
  if (items.length < 5) throw new Error('list layout changed');
  return items;
}
