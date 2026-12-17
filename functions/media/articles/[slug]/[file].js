import { db } from '../../../_lib/store.js';
// /media/articles/<slug>/v<ver>.jpg | .webp | -800.webp  ->  an admin article's thumbnail stored in KV
export async function onRequestGet(ctx) {
  // photos are served from the Cloudflare cache when possible, so views don't use KV reads
  let c = null; try { c = caches.default; } catch (e) { c = null; }
  const key = new Request(new URL(ctx.request.url).origin + new URL(ctx.request.url).pathname);
  if (c) { try { const hit = await c.match(key); if (hit) return hit; } catch (e) { /* read KV */ } }
  let res;
  try { res = await serve(ctx); } catch (e) { return new Response('Temporarily unavailable', { status: 503, headers: { 'Retry-After': '3600' } }); }
  if (c && res.status === 200) { try { ctx.waitUntil(c.put(key, res.clone())); } catch (e) { /* best effort */ } }
  return res;
}

async function serve({ params, env }) {
  const slug = String(params.slug || '');
  const m = String(params.file || '').match(/^v([a-z0-9]+)(-800)?\.(jpg|webp)$/);
  if (!m || !/^[a-z0-9-]+$/.test(slug) || !db(env)) return new Response('Not found', { status: 404 });
  const key = m[3] === 'jpg' ? 'jpg' : m[2] ? 'w800' : 'webp';
  const got = await db(env).getWithMetadata('art-img:' + slug + ':' + key, { type: 'arrayBuffer' });
  if (!got || !got.value) return new Response('Not found', { status: 404 });
  const meta = got.metadata || {};
  return new Response(got.value, { headers: { 'Content-Type': meta.type || (m[3] === 'jpg' ? 'image/jpeg' : 'image/webp'), 'Cache-Control': meta.ver === m[1] ? 'public, max-age=31536000, immutable' : 'public, max-age=300' } });
}
