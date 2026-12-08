// /for-speakers/  static page with admin-published articles in the "new articles" block
import { getPublishedArticles, injectHomeArticles } from '../_lib/articles.js';

export async function onRequestGet({ env, next }) {
  const res = await next();
  if (res.status !== 200 || !(res.headers.get('Content-Type') || '').includes('text/html')) return res;
  let html = await res.text();
  try { html = injectHomeArticles(html, await getPublishedArticles(env)); } catch (e) { /* static page */ }
  return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=60' } });
}
