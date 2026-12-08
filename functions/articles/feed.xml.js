// /articles/feed.xml  the static feed with admin-published articles first
import { getPublishedArticles, imgBase } from '../_lib/articles.js';
import { esc, SITE } from '../_lib/speakers.js';

export async function onRequestGet({ env, next }) {
  const res = await next();
  if (res.status !== 200) return res;
  let xml = await res.text();
  try {
    const list = await getPublishedArticles(env);
    const items = list.map((a) => { const u = SITE + '/articles/' + a.slug + '/'; return '<item><title>' + esc(a.title) + '</title><link>' + u + '</link><guid>' + u + '</guid><pubDate>' + new Date(a.date + 'T06:00:00Z').toUTCString() + '</pubDate><description>' + esc(a.desc) + '</description><enclosure url="' + SITE + imgBase(a) + '.jpg" type="image/jpeg" length="0"/></item>\n'; }).join('');
    const i = xml.indexOf('<item>');
    if (items && i >= 0) xml = xml.slice(0, i) + items + xml.slice(i);
  } catch (e) { /* static feed */ }
  return new Response(xml, { headers: { 'Content-Type': res.headers.get('Content-Type') || 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'X-Robots-Tag': 'noindex' } });
}
