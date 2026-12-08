// /articles/  the static article list with admin-published articles added on top
import { getPublishedArticles, injectArticleIndex } from '../_lib/articles.js';

export async function onRequestGet({ env, next }) {
  const res = await next();
  if (res.status !== 200 || !(res.headers.get('Content-Type') || '').includes('text/html')) return res;
  let html = await res.text();
  try { html = injectArticleIndex(html, await getPublishedArticles(env)); } catch (e) { /* static list */ }
  return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=60' } });
}
