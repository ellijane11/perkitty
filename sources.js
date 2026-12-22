// Community-kept lists of student perks on GitHub. Each is a Markdown file that the
// parser below reads: list items, "### [Name](link)" headings, or table rows.
export const LISTS = [
  { name: 'Student Developer Resources', repo: 'serithemage/awesome-student-developer-resources' },
  { name: 'Edu Perks', repo: 'sdhutchins/awesome-edu-perks' },
  { name: 'Student Software Deals', repo: 'couponswift/awesome-student-software-deals' },
  { name: 'Student Perks', repo: 'jhaxce/student-perks' },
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
      add(col('name'), link[2], [col('benefit'), col('description')].map(plain).filter(Boolean).join(' · '), {
        ...(type === 'free' || type === 'credit' ? { kind: 'free' } : type === 'discount' ? { kind: 'discount' } : {}),
        ...(who.includes('open to all') ? { student: false } : who.includes('student') ? { student: true } : {}),
      });
    } else table = null;
  }
  return out;
}

export async function fetchList(list) {
  const res = await fetch(`https://raw.githubusercontent.com/${list.repo}/HEAD/README.md`, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const items = parseList(await res.text(), list.name);
  if (items.length < 5) throw new Error('list layout changed');
  return items;
}
