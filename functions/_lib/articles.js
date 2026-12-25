// Articles published from the admin panel. They are stored in KV and rendered on request with the same
// page design as the static articles: a static article is used as the page template and its content swapped.
import { Marked } from './marked.js';
import { esc, sha, SITE, kvCached, kvForget } from './speakers.js';
import { STATIC_DATES } from './article-dates.js';
import { db } from './store.js';

// The static article whose page is the template, and the exact text in it that gets swapped.
export const TPL = {
  slug: 'how-to-price-a-corporate-wellbeing-workshop',
  title: 'How to Price a Corporate Wellbeing Workshop: 2026 Rates, Formulas and Rate Cards',
  seo: 'How to Price a Corporate Wellbeing Workshop',
  desc: 'How to price a corporate wellbeing workshop: real 2026 market rates, a floor-price formula, pricing models HR expects, three rate cards and a quote to copy.',
  dek: 'Real UK and US market rates, a simple floor-price formula, the pricing models HR expects, three example rate cards and a quote you can copy.',
  alt: 'Wellbeing speaker talking on a panel at a corporate workshop, with the title Price Your Wellbeing Workshop',
  keywords: 'how to price a corporate wellbeing workshop, wellbeing workshop prices, corporate wellbeing workshop cost, how much to charge for a wellness workshop, wellbeing speaker fees, mental health workshop price',
  date: '2026-12-08', dateLabel: '8 December 2026', mins: 17, kicker: 'Guide'
};

// The topic filters on /articles/ (data-topic value and label).
export const ATOPICS = [
  ['become', 'Become a speaker'], ['skills', 'Speaking skills'], ['websites', 'Speaker websites'],
  ['marketing', 'Bios, video & proof'], ['planners', 'For event planners']
];
export const topicLabel = (t) => (ATOPICS.find((x) => x[0] === t) || ATOPICS[2])[1];

const T = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);
export function aslug(t) {
  return String(t || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90);
}
export function dateLabel(d) {
  const x = new Date(d + 'T12:00:00Z');
  return isNaN(x) ? d : x.getUTCDate() + ' ' + x.toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' }) + ' ' + x.getUTCFullYear();
}
export function wordCount(md) { return String(md || '').replace(/[#*>|\[\]()`_-]/g, ' ').split(/\s+/).filter(Boolean).length; }
export function readMins(md) { return Math.max(1, Math.round(wordCount(md) / 225)); }

// ---------- storage ----------
export async function getArticleIndex(env, opt = {}) {
  if (!db(env)) return [];
  try { return JSON.parse((opt.cached ? await kvCached(env, 'art-index', 120) : await db(env).get('art-index')) || '[]'); } catch (e) { return []; }
}
// An article is live once it is published and its date has arrived (UTC). A published article with a
// future date is scheduled: it stays hidden, with a private preview link, until that day.
export const todayUTC = () => new Date().toISOString().slice(0, 10);
export const isLive = (a) => !!(a && a.published && String(a.date || '') <= todayUTC());
// live articles, newest first (public pages read through the edge cache)
export async function getPublishedArticles(env, opt = { cached: true }) {
  return (await getArticleIndex(env, opt)).filter(isLive).sort((a, b) => String(b.date + b.createdAt).localeCompare(String(a.date + a.createdAt)));
}
export async function getArticle(env, slug, opt = {}) {
  if (!db(env) || !slug) return null;
  try { return JSON.parse((opt.cached ? await kvCached(env, 'art:' + slug, 120) : await db(env).get('art:' + slug)) || 'null'); } catch (e) { return null; }
}
export function artSummary(a) {
  return { slug: a.slug, title: a.title, seo: a.seo, desc: a.desc, dek: a.dek, alt: a.alt, topic: a.topic, kicker: a.kicker, date: a.date, mins: a.mins, imgVer: a.imgVer || '', published: !!a.published, createdAt: a.createdAt, updatedAt: a.updatedAt };
}
export async function writeArticleIndex(env, list) {
  list.sort((a, b) => String(b.date + b.createdAt).localeCompare(String(a.date + a.createdAt)));
  await db(env).put('art-index', JSON.stringify(list));
  await kvForget('art-index');
}
export async function articlePreviewToken(env, slug) { return (await sha((env.ADMIN_PASSWORD || '') + ':art-preview:' + slug)).slice(0, 24); }
// image base path; files are <base>.jpg, <base>.webp and <base>-800.webp
export function imgBase(a) { return a.imgVer ? '/media/articles/' + a.slug + '/v' + a.imgVer : '/assets/img/' + TPL.slug; }

// Clean and validate an article from the admin form. Returns { article } or { error }.
export function cleanArticle(d, existing) {
  const a = Object.assign({}, existing || {});
  a.title = T(d.title, 160);
  if (!a.title) return { error: 'Add a title.' };
  a.slug = aslug(d.slug || a.title);
  if (!a.slug) return { error: 'Add a web address.' };
  a.seo = T(d.seo, 70) || a.title.split(':')[0].slice(0, 70);
  a.desc = T(d.desc, 200);
  if (!a.desc) return { error: 'Add a meta description (140 to 160 characters works best).' };
  a.dek = T(d.dek, 260) || a.desc;
  a.alt = T(d.alt, 220) || a.title;
  a.keywords = T(d.keywords, 400);
  a.kicker = T(d.kicker, 30) || 'Guide';
  a.topic = ATOPICS.some((x) => x[0] === d.topic) ? d.topic : 'websites';
  a.date = /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || '')) ? d.date : new Date().toISOString().slice(0, 10);
  a.md = String(d.md || '').replace(/\r\n/g, '\n').replace(/^\s*#\s+[^\n]*\n+/, '').trim().slice(0, 200000);
  if (a.md.length < 200) return { error: 'The article text is too short.' };
  a.mins = readMins(a.md);
  a.published = !!d.published;
  return { article: a };
}

// ---------- markdown ----------
function headingId(text, used) {
  let id = text.normalize('NFKD').replace(/[^\x00-\x7f]/g, '').replace(/[^\w\s-]/g, '').trim().toLowerCase().replace(/[-\s]+/g, '-') || 'section';
  let out = id, n = 1;
  while (used.has(out)) out = id + '_' + n++;
  used.add(out);
  return out;
}
export function mdToHtml(md) {
  const used = new Set();
  const m = new Marked({ gfm: true });
  m.use({
    renderer: {
      heading(text, level) {
        const plain = text.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
        return '<h' + level + ' id="' + headingId(plain, used) + '">' + text + '</h' + level + '>\n';
      },
      table(header, body) { return '<div class="tbl"><table>\n<thead>\n' + header + '</thead>\n' + (body ? '<tbody>' + body + '</tbody>' : '') + '</table></div>\n'; }
    }
  });
  return m.parse(String(md || '')).replace(/<\/script/gi, '<\\/script').replace(/\{\{/g, '{ {');
}
function faqFrom(md) {
  const i = md.indexOf('## Frequently asked questions');
  if (i < 0) return [];
  let e = md.indexOf('\n## ', i + 5); if (e < 0) e = md.length;
  const out = [];
  const re = /### (.+?)\n\n([\s\S]+?)(?=\n\n###|$)/g;
  let m; const part = md.slice(i, e).trim() + '\n';
  while ((m = re.exec(part))) out.push([m[1].trim(), m[2].trim().replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*/g, '')]);
  return out;
}
const plain = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

function replaceAll(s, a, b) { return a && a !== b ? s.split(a).join(b) : s; }

// Build the article page from the template page's HTML.
export function renderArticle(tpl, a) {
  const P = '<div class="prose">' + mdToHtml(a.md);
  const h2 = [...P.matchAll(/<h2 id="([^"]+)">([\s\S]*?)<\/h2>/g)];
  const TOC = '<span class="toc-h">In this article</span><ol>' + h2.map((m) => '<li><a href="#' + m[1] + '">' + m[2].replace(/<[^>]+>/g, '') + '</a></li>').join('') + '</ol>';
  const faq = faqFrom(a.md);
  let s = tpl;
  // article body (twice: the pre-rendered page and the page template)
  let out = '', pos = 0, k;
  while ((k = s.indexOf('<div class="prose">', pos)) >= 0) {
    const j = s.indexOf('</div><div style="max-width: 720px', k);
    if (j < 0) break;
    out += s.slice(pos, k) + P; pos = j;
  }
  s = out + s.slice(pos);
  s = s.replace(/<span class="toc-h">In this article<\/span><ol>[\s\S]*?<\/ol>/g, () => TOC);
  // header: kicker and reading time
  s = s.split('>' + TPL.kicker + ' · ' + TPL.mins + ' min read<').join('>' + esc(a.kicker) + ' · ' + a.mins + ' min read<');
  s = replaceAll(s, TPL.mins + ' min read', a.mins + ' min read');
  // structured data
  const url = SITE + '/articles/' + a.slug + '/';
  const img = SITE + imgBase(a) + '.jpg';
  const li = s.indexOf('application/ld+json">');
  if (li >= 0) {
    const i = li + 'application/ld+json">'.length, j = s.indexOf('</script>', i);
    try {
      const g = JSON.parse(s.slice(i, j));
      g['@graph'] = (g['@graph'] || []).filter((n) => n['@type'] !== 'FAQPage' || faq.length);
      for (const n of g['@graph']) {
        if (n['@type'] === 'BreadcrumbList' && n.itemListElement && n.itemListElement[2]) Object.assign(n.itemListElement[2], { name: a.title, item: url });
        if (n['@type'] === 'BlogPosting') {
          Object.assign(n, { headline: a.title, alternativeHeadline: a.seo, description: a.desc, url, mainEntityOfPage: url, datePublished: a.date, dateModified: String(a.updatedAt || a.date).slice(0, 10), wordCount: wordCount(a.md), timeRequired: 'PT' + a.mins + 'M', articleSection: a.kicker, keywords: a.keywords });
          if (n.image) Object.assign(n.image, { url: img, caption: a.alt });
          if ('articleBody' in n) n.articleBody = plain(P);
        }
        if (n['@type'] === 'FAQPage') n.mainEntity = faq.map(([q, ans]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: ans } }));
      }
      s = s.slice(0, i) + JSON.stringify(g).replace(/</g, '\\u003c') + s.slice(j);
    } catch (e) { /* keep */ }
  }
  // text swaps (full title before the shorter SEO title)
  const pairs = [
    [encodeURIComponent(TPL.title), encodeURIComponent(a.title)], [encodeURIComponent(TPL.seo), encodeURIComponent(a.seo)],
    [TPL.title, esc(a.title)], [TPL.seo, esc(a.seo)], [TPL.desc, esc(a.desc)], [TPL.alt, esc(a.alt)], [TPL.keywords, esc(a.keywords)],
    ['/assets/img/' + TPL.slug, imgBase(a)], [TPL.slug, a.slug], [TPL.dateLabel, dateLabel(a.date)], [TPL.date, a.date]
  ];
  for (const [x, y] of pairs) s = replaceAll(s, x, y);
  return s;
}

// ---------- cards on other pages ----------
// /articles/ grid: the newest admin article becomes the featured card; the rest follow it
export function injectArticleIndex(html, list) {
  if (!list.length) return html;
  const cardRe = /<a href="\/articles\/([a-z0-9-]+)\/" class="ix-card[^"]*"[\s\S]*?<\/a>/g;
  const plainCard = (c) => c.replace('ix-card ix-feat', 'ix-card').replace('sizes="(max-width: 860px) 100vw, 1100px"', 'sizes="(max-width: 640px) 100vw, (max-width: 1020px) 50vw, 380px"').replace('fetchpriority="high"', 'loading="lazy" decoding="async"').replace(/<b>Latest · ([^<]*)<\/b>/, '<b>$1</b>');
  const featCard = (c, amp) => {
    if (c.includes('ix-card ix-feat')) return c;
    const lab = (c.match(/<span class="ix-meta"><b>([^<]*)<\/b>/) || [])[1] || '';
    return c.replace('class="ix-card"', 'class="ix-card ix-feat"').replace('sizes="(max-width: 640px) 100vw, (max-width: 1020px) 50vw, 380px"', 'sizes="(max-width: 860px) 100vw, 1100px"').replace('loading="lazy" decoding="async"', 'fetchpriority="high"').replace('<span class="ix-meta"><b>' + lab + '</b>', '<span class="ix-meta"><b>Latest · ' + lab + '</b>');
  };
  const fill = (c, a, amp) => {
    const base = imgBase(a), lab = amp ? esc(topicLabel(a.topic)) : topicLabel(a.topic).replace(/[<>"]/g, '');
    const q = (a.title + ' ' + a.dek + ' guide').toLowerCase().replace(/&/g, 'and').replace(/["<>]/g, '');
    return c.replace(/href="\/articles\/[a-z0-9-]+\/"/, 'href="/articles/' + a.slug + '/"')
      .replace(/data-topic="[^"]*"/, 'data-topic="' + a.topic + '"').replace(/data-q="[^"]*"/, 'data-q="' + esc(q) + '"')
      .replace(/srcset="[^"]*"/, 'srcset="' + base + '-800.webp 800w, ' + base + '.webp 2400w"')
      .replace(/<img src="[^"]*" alt="[^"]*"/, '<img src="' + base + '.jpg" alt="' + esc(a.alt) + '"')
      .replace(/<span class="ix-meta"><b>[^<]*<\/b><i><\/i>[^<]*<\/span>/, '<span class="ix-meta"><b>' + lab + '</b><i></i>' + a.mins + ' min read</span>')
      .replace(/<span class="ix-t">[^<]*<\/span>/, '<span class="ix-t">' + esc(a.title) + '</span>')
      .replace(/<span class="ix-d">[^<]*<\/span>/, '<span class="ix-d">' + esc(a.dek) + '</span>');
  };
  // the page holds the card grid more than once; each copy starts with the featured card
  const cards = [...html.matchAll(cardRe)];
  const groups = [];
  for (const m of cards) {
    if (m[0].slice(0, 200).includes('ix-card ix-feat') || !groups.length) groups.push([]);
    groups[groups.length - 1].push(m);
  }
  let out = '', pos = 0;
  groups.forEach((g, gi) => {
    const amp = gi === 0, tmpl = plainCard(g[0][0]);
    // newest first: admin articles go before the first static article that is older
    const kv = list.slice().sort((x, y) => String(y.date).localeCompare(String(x.date))), merged = [];
    for (const m of g) {
      const d = STATIC_DATES[m[1]] || '';
      while (kv.length && String(kv[0].date) > d) merged.push(plainCard(fill(tmpl, kv.shift(), amp)));
      merged.push(plainCard(m[0]));
    }
    kv.forEach((a) => merged.push(plainCard(fill(tmpl, a, amp))));
    merged[0] = featCard(merged[0], amp);
    const start = g[0].index, last = g[g.length - 1], end = last.index + last[0].length;
    out += html.slice(pos, start) + merged.join('');
    pos = end;
  });
  html = out + html.slice(pos);
  // filter counts
  html = html.replace(/(data-f="([a-z]+)"[^>]*>[^<]*<span>)(\d+)(<\/span>)/g, (m, a, f, num, b) => a + (Number(num) + list.filter((x) => f === 'all' || x.topic === f).length) + b);
  html = html.replace('"blogPost": [', '"blogPost": [' + list.map((a) => JSON.stringify({ '@type': 'BlogPosting', headline: a.title, url: SITE + '/articles/' + a.slug + '/' }).replace(/</g, '\\u003c') + ', ').join(''));
  return html;
}

// Home and For speakers: the "new articles" block (one large card and four rows)
export function injectHomeArticles(html, list) {
  if (!list.length) return html;
  return html.replace(/<div class="ah-grid"[\s\S]*?MORE NEW ARTICLES[\s\S]*?<\/a><\/div><\/div>/g, (g) => {
    const fm = g.match(/<a href="\/articles\/([a-z0-9-]+)\/" class="ah-feat"[\s\S]*?<\/a>/);
    const rows = [...g.matchAll(/<a href="\/articles\/([a-z0-9-]+)\/" class="ah-row"[\s\S]*?<\/a>/g)];
    if (!fm || !rows.length) return g;
    const feat = fm[0], rowT = rows[0][0];
    const info = (c, slug) => ({ slug, base: '/assets/img/' + slug, alt: (c.match(/alt="([^"]*)"/) || [])[1] || '', title: (c.match(/<h3[^>]*>([^<]*)<\/h3>/) || [])[1] || '', label: ((c.match(/color: #e31837;">([^<]*)<\/span>/) || [])[1] || '').replace(/^New · /, '') });
    const items = list.map((a) => ({ slug: a.slug, base: imgBase(a), alt: esc(a.alt), title: esc(a.title), label: esc(topicLabel(a.topic)) + ' · ' + a.mins + ' min read', dek: esc(a.dek), date: a.date }))
      .concat([info(feat, fm[1])], rows.map((r) => info(r[0], r[1])))
      .map((it, i) => ({ ...it, k: i < list.length ? 1 : 0, date: it.date || STATIC_DATES[it.slug] || '', i }))
      .sort((x, y) => String(y.date).localeCompare(String(x.date)) || x.k - y.k || x.i - y.i);
    const swapImg = (c, from, it) => c.split('/assets/img/' + from).join(it.base).replace(/href="\/articles\/[a-z0-9-]+\/"/, 'href="/articles/' + it.slug + '/"').replace(/alt="[^"]*"/, 'alt="' + it.alt + '"').replace(/(<h3[^>]*>)[^<]*(<\/h3>)/, '$1' + it.title + '$2');
    const f0 = items[0];
    let nf = f0.slug === fm[1] ? feat : swapImg(feat, fm[1], f0).replace(/(color: #e31837;">)[^<]*(<\/span>)/, '$1New · ' + f0.label + '$2').replace(/(<p[^>]*>)[^<]*(<\/p>)/, '$1' + f0.dek + '$2').replace(/datetime="[^"]*">[^<]*</, 'datetime="' + f0.date + '">' + dateLabel(f0.date) + '<');
    const nr = items.slice(1, 1 + rows.length).map((it) => swapImg(rowT, rows[0][1], it).replace(/(color: #e31837;">)[^<]*(<\/span>)/, '$1' + it.label + '$2')).join('');
    const g2 = g.replace(feat, nf);
    const rs = g2.indexOf(rows[0][0]), last = rows[rows.length - 1][0], re_ = g2.indexOf(last) + last.length;
    return g2.slice(0, rs) + nr + g2.slice(re_);
  });
}
