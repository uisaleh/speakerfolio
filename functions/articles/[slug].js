// /articles/<slug>/  static articles are served as they are; articles published from the admin panel are rendered from KV
import { getArticle, renderArticle, articlePreviewToken, TPL, isLive } from '../_lib/articles.js';

export async function onRequestGet({ request, env, params, next }) {
  const res = await next();
  if (res.status !== 404) return res;
  const url = new URL(request.url);
  const slug = String(params.slug || '').toLowerCase();
  if (!/^[a-z0-9-]+$/.test(slug)) return res;
  const a = await getArticle(env, slug, { cached: !url.searchParams.has('preview') });
  if (!a) return res;
  if (!url.pathname.endsWith('/')) return Response.redirect(url.origin + url.pathname + '/' + url.search, 301);
  let preview = false;
  if (!isLive(a)) {
    const tok = url.searchParams.get('preview');
    if (!tok || tok !== (await articlePreviewToken(env, slug))) return res;
    preview = true;
  }
  const t = await env.ASSETS.fetch(new Request(new URL('/articles/' + TPL.slug + '/', request.url)));
  if (t.status !== 200) return res;
  let html = renderArticle(await t.text(), a);
  if (preview) {
    html = html.replace('<meta name="robots" content="index', '<meta name="robots" content="noindex').replace('<head>', '<head><meta name="robots" content="noindex">')
      .replace('<body>', '<body><div style="position:sticky;top:0;z-index:99;background:#e31837;color:#fff;font:700 14px/1 system-ui,sans-serif;padding:12px 16px;text-align:center">' + (a.published ? 'Scheduled for ' + a.date + '. Only people with this link can see it until then.' : 'Draft preview. Only people with this link can see it.') + '</div>');
  }
  return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': preview ? 'no-store' : 'public, max-age=60', ...(preview ? { 'X-Robots-Tag': 'noindex' } : {}) } });
}
