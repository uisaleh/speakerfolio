// /media/articles/<slug>/v<ver>.jpg | .webp | -800.webp  ->  an admin article's thumbnail stored in KV
export async function onRequestGet({ params, env }) {
  const slug = String(params.slug || '');
  const m = String(params.file || '').match(/^v([a-z0-9]+)(-800)?\.(jpg|webp)$/);
  if (!m || !/^[a-z0-9-]+$/.test(slug) || !env.SUBMISSIONS) return new Response('Not found', { status: 404 });
  const key = m[3] === 'jpg' ? 'jpg' : m[2] ? 'w800' : 'webp';
  const got = await env.SUBMISSIONS.getWithMetadata('art-img:' + slug + ':' + key, { type: 'arrayBuffer' });
  if (!got || !got.value) return new Response('Not found', { status: 404 });
  const meta = got.metadata || {};
  return new Response(got.value, { headers: { 'Content-Type': meta.type || (m[3] === 'jpg' ? 'image/jpeg' : 'image/webp'), 'Cache-Control': meta.ver === m[1] ? 'public, max-age=31536000, immutable' : 'public, max-age=300' } });
}
