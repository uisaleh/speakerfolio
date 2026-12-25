// /api/articles  (admin only)
//   GET                       the list of admin articles
//   GET  ?slug=<slug>         one article with its text
//   POST { action:'save', article, oldSlug?, images? }   create or update (images: { jpg, webp, w800 } data URLs)
//   POST { action:'delete', slug }
import { json, authorised, telegram } from '../_lib/speakers.js';
import { getArticleIndex, getArticle, cleanArticle, artSummary, writeArticleIndex, articlePreviewToken, ATOPICS, isLive } from '../_lib/articles.js';
import { pingIndexNow } from '../_lib/indexnow.js';
import { db } from '../_lib/store.js';

const SITE = 'https://speakerfolio.com';

function decode(dataUrl, type) {
  const m = String(dataUrl || '').match(/^data:(image\/(?:jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m || (type && m[1] !== type)) return null;
  const bin = atob(m[2]);
  if (bin.length > 1500000) return null;
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return { type: m[1], bytes: out };
}

async function staticExists(env, request, slug) {
  try {
    const r = await env.ASSETS.fetch(new Request(new URL('/articles/' + slug + '/', request.url)));
    return r.status === 200;
  } catch (e) { return false; }
}

export async function onRequestGet({ request, env }) {
  if (!(await authorised(request, env))) return json({ ok: false, error: 'Not signed in.' }, 401);
  if (!db(env)) return json({ ok: false, error: 'KV storage is not connected.' }, 500);
  const slug = new URL(request.url).searchParams.get('slug');
  if (slug) {
    const a = await getArticle(env, slug);
    if (!a) return json({ ok: false, error: 'Article not found.' }, 404);
    return json({ ok: true, article: a, preview: SITE + '/articles/' + a.slug + '/?preview=' + (await articlePreviewToken(env, a.slug)) });
  }
  return json({ ok: true, articles: await getArticleIndex(env), topics: ATOPICS });
}

export async function onRequestPost({ request, env }) {
  if (!(await authorised(request, env))) return json({ ok: false, error: 'Not signed in.' }, 401);
  if (!db(env)) return json({ ok: false, error: 'KV storage is not connected.' }, 500);
  let body;
  try { body = await request.json(); } catch (e) { return json({ ok: false, error: 'Bad request.' }, 400); }
  const KV = db(env);
  let list = await getArticleIndex(env);

  if (body.action === 'delete') {
    const slug = String(body.slug || '');
    const a = await getArticle(env, slug);
    if (!a) return json({ ok: false, error: 'Article not found.' }, 404);
    await Promise.all([KV.delete('art:' + slug), KV.delete('art-img:' + slug + ':jpg'), KV.delete('art-img:' + slug + ':webp'), KV.delete('art-img:' + slug + ':w800')]);
    await writeArticleIndex(env, list.filter((x) => x.slug !== slug));
    return json({ ok: true });
  }

  if (body.action !== 'save') return json({ ok: false, error: 'Unknown action.' }, 400);
  const oldSlug = String(body.oldSlug || '');
  const existing = oldSlug ? await getArticle(env, oldSlug) : null;
  if (oldSlug && !existing) return json({ ok: false, error: 'That article no longer exists. Reload the list.' }, 404);
  const res = cleanArticle(body.article || {}, existing);
  if (res.error) return json({ ok: false, error: res.error }, 400);
  const a = res.article;
  if (a.slug !== oldSlug) {
    if (await getArticle(env, a.slug)) return json({ ok: false, error: 'Another article already uses this web address.' }, 409);
    if (await staticExists(env, request, a.slug)) return json({ ok: false, error: 'An article already lives at /articles/' + a.slug + '/. Choose another web address.' }, 409);
  }
  const now = new Date().toISOString();
  a.createdAt = (existing && existing.createdAt) || now;
  a.updatedAt = now;

  // thumbnail: 1200x630 JPG and WebP plus an 800px WebP, made in the browser
  const im = body.images;
  if (im) {
    const jpg = decode(im.jpg, 'image/jpeg'), webp = decode(im.webp), w800 = decode(im.w800);
    if (!jpg || !webp || !w800) return json({ ok: false, error: 'The thumbnail could not be read. Try another JPG or PNG.' }, 400);
    const ver = Date.now().toString(36);
    await Promise.all([
      KV.put('art-img:' + a.slug + ':jpg', jpg.bytes, { metadata: { ver, type: jpg.type } }),
      KV.put('art-img:' + a.slug + ':webp', webp.bytes, { metadata: { ver, type: webp.type } }),
      KV.put('art-img:' + a.slug + ':w800', w800.bytes, { metadata: { ver, type: w800.type } })
    ]);
    a.imgVer = ver;
  } else if (existing && existing.slug !== a.slug && existing.imgVer) {
    // moved to a new address: move the images too
    for (const k of ['jpg', 'webp', 'w800']) {
      const got = await KV.getWithMetadata('art-img:' + existing.slug + ':' + k, { type: 'arrayBuffer' });
      if (got && got.value) await KV.put('art-img:' + a.slug + ':' + k, got.value, { metadata: got.metadata });
    }
  }
  if (a.published && !a.imgVer) return json({ ok: false, error: 'Add a thumbnail before publishing.' }, 400);

  await KV.put('art:' + a.slug, JSON.stringify(a));
  if (existing && existing.slug !== a.slug) {
    await Promise.all([KV.delete('art:' + existing.slug), KV.delete('art-img:' + existing.slug + ':jpg'), KV.delete('art-img:' + existing.slug + ':webp'), KV.delete('art-img:' + existing.slug + ':w800')]);
  }
  list = list.filter((x) => x.slug !== a.slug && x.slug !== oldSlug);
  list.push(artSummary(a));
  await writeArticleIndex(env, list);

  const url = SITE + '/articles/' + a.slug + '/';
  if (isLive(a)) {
    await pingIndexNow([url, SITE + '/articles/', SITE + '/', SITE + '/sitemap.xml']);
    if (!existing || !isLive(existing)) await telegram(env, '📝 New article published on Speakerfolio\n' + a.title + '\n' + url);
  }
  return json({ ok: true, article: a, url, preview: url + '?preview=' + (await articlePreviewToken(env, a.slug)) });
}
export async function onRequest() { return json({ ok: false, error: 'Use GET or POST.' }, 405); }
