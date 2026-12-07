// Compares each directory seed with its speakerfolio.com website and lists
// videos and social links shown on the website but missing from the profile.
// Run: node scripts/profile-sync-check.mjs
import fs from 'node:fs';
import { SEEDS, PATCHES } from '../functions/_lib/seed.js';
const merged = SEEDS.map(s => {
  const r = JSON.parse(JSON.stringify(s));
  for (const p of PATCHES.filter(p => p.slug === s.slug)) {
    if (p.set) Object.assign(r, p.set);
    if (p.links) r.links = Object.assign({}, r.links || {}, p.links);
  }
  return r;
});
let gaps = 0;
for (const s of merged) {
  const m = ((s.links && s.links.website) || '').match(/https?:\/\/([a-z0-9-]+)\.speakerfolio\.com/);
  if (!m || !fs.existsSync(m[1] + '/index.html')) continue;
  const html = fs.readFileSync(m[1] + '/index.html', 'utf8');
  const miss = [];
  const yt = html.match(/(?:youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?v=)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  if (yt && !s.video) miss.push('video https://www.youtube.com/watch?v=' + yt[1]);
  for (const [k, re] of [['instagram', /https:\/\/(?:www\.)?instagram\.com\/[^"' ]+/], ['facebook', /https:\/\/(?:www\.)?facebook\.com\/[^"' ]+/], ['linkedin', /https:\/\/(?:www\.)?linkedin\.com\/in\/[^"' ]+/], ['youtube', /https:\/\/(?:www\.)?youtube\.com\/(?:@|c\/|channel\/)[^"' ]+/]]) {
    const f = html.match(re); if (f && !(s.links || {})[k]) miss.push(k + ' ' + f[0]);
  }
  if (miss.length) { gaps++; console.log(s.slug + ': ' + miss.join(' | ')); }
}
console.log(gaps ? gaps + ' profile(s) need updates' : 'All profiles match their websites');
