// Admin-only: move every KV key into D1, verify it byte for byte, then switch the site to D1.
//   GET  /api/migrate?step=status                      where things stand (mode, rows, sizes by prefix)
//   POST /api/migrate?step=copy&cursor=..&limit=..     copy one page of KV keys into D1 (repeat until done)
//   POST /api/migrate?step=verify&cursor=..&limit=..   compare one page of KV keys with D1 by SHA-256
//   POST /api/migrate?step=switch                      use D1 from now on (only after a full, clean verify)
//   POST /api/migrate?step=back                        go back to reading KV (D1 keeps getting copies)
// KV itself is never changed or deleted here.
import { authorised, json } from '../_lib/speakers.js';
import { ensureSchema, backend, forgetBackend, d1PutStatements, kindOf, sha256 } from '../_lib/store.js';

const prefixOf = (k) => (k.match(/^[a-z-]+(?=:)/) || [k])[0];

export async function onRequest({ request, env }) {
  if (!(await authorised(request, env))) return json({ ok: false, error: 'Not signed in.' }, 401);
  if (!env.SUBMISSIONS) return json({ ok: false, error: 'KV (SUBMISSIONS) is not bound.' }, 500);
  if (!env.DB) return json({ ok: false, error: 'D1 is not bound yet. Add a D1 binding named DB to the Pages project.' }, 500);
  const url = new URL(request.url);
  const step = url.searchParams.get('step') || 'status';
  const cursor = url.searchParams.get('cursor') || undefined;
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 10, 1), 40);
  const kv = env.SUBMISSIONS, db = env.DB;
  try {
    await ensureSchema(db);

    if (step === 'status') {
      const rows = await db.prepare("SELECT CASE WHEN instr(key, ':') > 0 THEN substr(key, 1, instr(key, ':') - 1) ELSE key END AS p, COUNT(*) AS n, SUM(size) AS bytes FROM kv GROUP BY p ORDER BY p").all();
      const meta = await db.prepare('SELECT k, v FROM meta').all();
      return json({ ok: true, mode: await backend(env, true), d1: rows.results, meta: Object.fromEntries(meta.results.map((r) => [r.k, r.v])) });
    }

    if (request.method !== 'POST') return json({ ok: false, error: 'Use POST for this step.' }, 405);

    if (step === 'copy') {
      const page = await kv.list({ cursor, limit });
      const done = [];
      for (const k of page.keys) {
        const { value, metadata } = await kv.getWithMetadata(k.name, { type: 'arrayBuffer' });
        if (value == null) { done.push({ key: k.name, skipped: 'gone' }); continue; }
        const bytes = new Uint8Array(value);
        const kind = kindOf(k.name, value);
        await db.batch(await d1PutStatements(db, k.name, bytes, kind, metadata, k.expiration));
        done.push({ key: k.name, kind, size: bytes.byteLength });
      }
      return json({ ok: true, copied: done.length, keys: done, cursor: page.list_complete ? null : page.cursor, done: page.list_complete });
    }

    if (step === 'verify') {
      const page = await kv.list({ cursor, limit: Math.min(limit * 4, 100) });
      const names = page.keys.map((k) => k.name);
      const have = new Map();
      for (let i = 0; i < names.length; i += 50) {
        const part = names.slice(i, i + 50);
        if (!part.length) continue;
        const r = await db.prepare('SELECT key, sha, size, metadata FROM kv WHERE key IN (' + part.map(() => '?').join(',') + ')').bind(...part).all();
        r.results.forEach((x) => have.set(x.key, x));
      }
      const problems = [], byPrefix = {};
      for (const k of page.keys) {
        const p = prefixOf(k.name);
        byPrefix[p] = (byPrefix[p] || 0) + 1;
        const { value, metadata } = await kv.getWithMetadata(k.name, { type: 'arrayBuffer' });
        if (value == null) continue;
        const row = have.get(k.name);
        if (!row) { problems.push({ key: k.name, issue: 'missing in D1' }); continue; }
        const sum = await sha256(new Uint8Array(value));
        if (row.sha !== sum || row.size !== value.byteLength) problems.push({ key: k.name, issue: 'content differs', kvSize: value.byteLength, d1Size: row.size });
        else if (JSON.stringify(metadata ?? null) !== (row.metadata ?? 'null')) problems.push({ key: k.name, issue: 'metadata differs' });
      }
      return json({ ok: true, checked: page.keys.length, byPrefix, problems, cursor: page.list_complete ? null : page.cursor, done: page.list_complete });
    }

    if (step === 'switch') {
      const body = await request.json().catch(() => ({}));
      if (!body.verified || !Number.isFinite(Number(body.kvKeys))) return json({ ok: false, error: 'Run a full verify with no problems first, then send {verified:true, kvKeys:N}.' }, 400);
      const n = (await db.prepare('SELECT COUNT(*) AS n FROM kv').first()).n;
      if (n < Number(body.kvKeys)) return json({ ok: false, error: 'D1 has ' + n + ' keys but KV had ' + body.kvKeys + '. Not switching.' }, 409);
      const now = new Date().toISOString();
      await db.batch([
        db.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('backend', 'd1')"),
        db.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('switched_at', ?)").bind(now),
        db.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('kv_keys_at_switch', ?)").bind(String(body.kvKeys)),
      ]);
      forgetBackend();
      return json({ ok: true, mode: 'd1', d1Keys: n, switchedAt: now });
    }

    if (step === 'back') {
      await db.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('backend', 'mirror')").run();
      forgetBackend();
      return json({ ok: true, mode: 'mirror' });
    }

    return json({ ok: false, error: 'Unknown step.' }, 400);
  } catch (e) {
    return json({ ok: false, error: String((e && e.message) || e), step }, 500);
  }
}
