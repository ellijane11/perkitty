import test from 'node:test';
import assert from 'node:assert/strict';
import { parseList, readIndiaCatalogue, readIndiaAiOffers } from './sources.js';
import { mergeOffers, kindOf, urlKey, category, regionOf } from './logic.js';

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
  assert.equal(category('Entertainment (Music, Video & Streaming)'), 'Entertainment');
});

test('India sources are read and India wins when lists disagree on region', () => {
  const html = `<script>var DIRECT=[{"fid":"F1","name":"Swiggy — Students Rewards Program","offer":"Swiggy One Lite at ₹1 for 3 months","url":"https://www.swiggy.com/students","ourCat":"Food & Drink","steps":["Open the app","Verify your college ID"]}];
var UNIDAYS=[{"brand":"boAt","offer":"INR 500 Off on smartwatches","url":"https://www.myunidays.com/IN/en-US/partners/boat-lifestyle/view","ourCat":"Devices"},{"brand":"boAt","offer":"10% off headphones","url":"https://www.myunidays.com/IN/en-US/partners/boat-lifestyle/view","ourCat":"Audio"}];</script>`;
  const india = readIndiaCatalogue(html, 'IN');
  assert.deepEqual(india.map(e => e.name), ['Swiggy', 'boAt', 'boAt']);
  assert.deepEqual(india[0].steps, ['Open the app', 'Verify your college ID']);
  const ai = readIndiaAiOffers(JSON.stringify([
    { title: 'Old promo', claim: 'https://a.example', india: 'Confirmed India', claimDeadline: '2020-01-01' },
    { title: 'Student trial', claim: 'https://b.example', india: 'Confirmed India', claimDeadline: '2099-01-01', price: 'Free for 12 months', eligibility: 'Eligible college students' },
    { title: 'Closed', claim: 'https://c.example', availability: 'closed' },
  ]), 'AI');
  assert.deepEqual(ai.map(e => [e.name, e.region, e.kind, e.student]), [['Student trial', 'india', 'free', true]]);

  const us = { name: 'Swiggy', url: 'https://www.swiggy.com/students/', description: 'US only', section: 'Food', source: 'US list' };
  const { offers } = mergeOffers({ offers: {} }, [...india, us], 1);
  const list = Object.values(offers);
  assert.equal(list.length, 3);
  assert.equal(list.find(o => o.name === 'Swiggy').region, 'india');
  assert.equal(regionOf([{ name: 'Hulu', url: 'https://hulu.com/student', description: 'Students' }], 'Entertainment'), 'elsewhere');
  assert.equal(regionOf([{ name: 'Tool', url: 'https://x.dev', description: 'Free Pro' }], 'Developer tools'), 'worldwide');
  assert.equal(regionOf([{ name: 'Cafe', url: 'https://x.com', description: 'Free drink', listRegion: 'us' }], 'Food'), 'unknown');
});

test('a list checked for the first time adds no "new" offers', () => {
  const db = { offers: mergeOffers({ offers: {} }, parseList(md, 'A'), 1).offers };
  const extra = { name: 'Brand new', url: 'https://new.example', description: '', section: 'Cloud', source: 'B' };
  assert.equal(mergeOffers(db, [...parseList(md, 'A'), extra], 2, new Set(['B'])).added.length, 0);
  assert.equal(mergeOffers(db, [...parseList(md, 'A'), extra], 2).added.length, 1);
});
