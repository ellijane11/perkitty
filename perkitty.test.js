import test from 'node:test';
import assert from 'node:assert/strict';
import { parseList } from './sources.js';
import { mergeOffers, kindOf, urlKey, category } from './logic.js';

const md = `## Contents
- [Cloud](#cloud)

## Cloud
- 🎓 [Azure for Students](https://azure.microsoft.com/en-us/free/students/) - $100 credit, no card.
- 🆓 [Vercel](https://vercel.com/pricing) – Free plan for personal projects.

### [Spotify Premium Student](https://www.spotify.com/student/)

50% off Premium.

| Name | Description | Benefits | Type | Role/Req | Link |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Microsoft Azure for Students** | Microsoft Cloud | $100 Credit | **Credit** | Student (Email) | [Link](https://azure.microsoft.com/free/students) |
| **DigitalOcean** | VPS | $200 Credit | **Credit** | Student (GitHub Pack) | [Link](https://education.github.com/pack) |
| **Heroku** | PaaS | Credits | **Credit** | Student (GitHub Pack) | [Link](https://education.github.com/pack) |

## Contributing
- [Guide](https://example.com/contributing)
`;

test('reads list items, headings and tables, and skips the list\'s own sections', () => {
  const items = parseList(md, 'L');
  assert.deepEqual(items.map(i => i.name), ['Azure for Students', 'Vercel', 'Spotify Premium Student', 'Microsoft Azure for Students', 'DigitalOcean', 'Heroku']);
  assert.equal(items[0].student, true);
  assert.equal(items[1].student, false);
  assert.equal(items[1].description, 'Free plan for personal projects.');
  assert.equal(items[2].description, '50% off Premium.');
  assert.equal(items[3].kind, 'free');
  assert.equal(items[3].description, '$100 Credit · Microsoft Cloud');
});

test('same link in two lists is one offer; a hub link shared inside one list is not', () => {
  const a = parseList(md, 'A');
  const { offers } = mergeOffers({ offers: {} }, a.slice(0, 3).concat(parseList(md, 'B').slice(3)), 1);
  const names = Object.values(offers).map(o => o.name).sort();
  assert.deepEqual(names, ['Azure for Students', 'DigitalOcean', 'Heroku', 'Spotify Premium Student', 'Vercel']);
  assert.deepEqual(Object.values(offers).find(o => o.name === 'Azure for Students').lists, ['A', 'B']);
});

test('only offers that arrive after the first check are new, and ids stay put', () => {
  const items = parseList(md, 'A');
  const db = { offers: {} };
  const first = mergeOffers(db, items.slice(0, 2), 1);
  assert.equal(first.added.length, 0);
  db.offers = first.offers;
  const second = mergeOffers(db, items, 2);
  assert.deepEqual(second.added.map(o => o.name).sort(), ['DigitalOcean', 'Heroku', 'Spotify Premium Student']);
  assert.equal(second.offers[first.offers[Object.keys(first.offers)[0]].id].firstSeen, 1);
});

test('dropped offers linger for 30 days', () => {
  const items = parseList(md, 'A');
  const db = { offers: mergeOffers({ offers: {} }, items, 1).offers };
  const fewer = items.filter(i => !i.name.startsWith('Spotify'));
  const later = mergeOffers(db, fewer, 2).offers;
  assert.ok(Object.values(later).find(o => o.name.startsWith('Spotify')).gone);
  db.offers = later;
  assert.equal(Object.values(mergeOffers(db, fewer, 31 * 864e5).offers).some(o => o.name.startsWith('Spotify')), false);
});

test('free or discount, link keys and categories', () => {
  assert.equal(kindOf('1 month free, then the student rate of $6.99/month'), 'discount');
  assert.equal(kindOf('Free access to AutoCAD'), 'free');
  assert.equal(kindOf('Learning content'), null);
  assert.equal(urlKey('https://www.adobe.com/en-gb/education/'), urlKey('https://adobe.com/education'));
  assert.equal(category('Entertainment (Music, Video & Streaming)'), 'Music & streaming');
});
