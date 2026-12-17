import { db } from '../../_lib/store.js';
// /media/speakers/<slug>-<version>.webp  ->  the speaker photo stored in KV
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
  const m = String(params.file || '').match(/^([a-z0-9-]+)-([a-z0-9]+)\.webp$/);
  if (!m || !db(env)) return new Response('Not found', { status: 404 });
  const got = await db(env).getWithMetadata('photo:' + m[1], { type: 'arrayBuffer' });
  if (!got || !got.value) return new Response('Not found', { status: 404 });
  const meta = got.metadata || {};
  const fresh = meta.ver === m[2];
  return new Response(got.value, {
    headers: {
      'Content-Type': meta.type || 'image/webp',
      'Cache-Control': fresh ? 'public, max-age=31536000, immutable' : 'public, max-age=300'
    }
  });
}
