// Speakerfolio storage (D1 database speakerfolio-db, binding DB): a KV-compatible store that moves the data from Workers KV (binding SUBMISSIONS)
// to D1 (binding DB) without losing anything.
//
// Modes, read from D1's meta table ('backend'):
//   kv      no D1 binding yet: everything stays in KV.
//   mirror  D1 bound, move not finished: reads come from KV, every write and delete goes to KV and D1.
//   d1      move verified and switched: D1 only. KV is left untouched as a backup.
//
// One D1 row per KV key, value stored byte for byte (text as TEXT, files as BLOB). Values over CHUNK bytes
// are split into kv_chunk rows, because a D1 row holds at most 2 MB. Each row keeps a SHA-256 of its bytes
// so the move can be verified key by key.

export const CHUNK = 1800000;
const BIN = /^(photo|art-img|att):/;
const enc = new TextEncoder();

let schemaOk = false;
let modeCache = { v: '', at: 0 };

export async function ensureSchema(db) {
  if (schemaOk) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, kind TEXT NOT NULL, value BLOB, metadata TEXT, expiration INTEGER, chunks INTEGER NOT NULL DEFAULT 0, size INTEGER NOT NULL DEFAULT 0, sha TEXT NOT NULL, updated_at INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS kv_chunk (key TEXT NOT NULL, n INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (key, n))'),
    db.prepare('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)'),
  ]);
  schemaOk = true;
}

export async function backend(env, fresh = false) {
  if (!env.DB) return 'kv';
  if (!fresh && modeCache.v && Date.now() - modeCache.at < 30000) return modeCache.v;
  await ensureSchema(env.DB);
  const r = await env.DB.prepare("SELECT v FROM meta WHERE k = 'backend'").first();
  modeCache = { v: r && r.v === 'd1' ? 'd1' : 'mirror', at: Date.now() };
  return modeCache.v;
}
export function forgetBackend() { modeCache = { v: '', at: 0 }; }

export async function sha256(bytes) {
  const h = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function toBytes(value) {
  if (value == null) return new Uint8Array(0);
  if (typeof value === 'string') return enc.encode(value);
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  return enc.encode(String(value));
}
function blobBytes(v) {
  if (v == null) return new Uint8Array(0);
  if (typeof v === 'string') return enc.encode(v);
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (ArrayBuffer.isView(v)) return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  if (Array.isArray(v)) return Uint8Array.from(v);
  return new Uint8Array(0);
}

// statements that write one key to D1 (kind: 'text' or 'bin')
export async function d1PutStatements(db, key, bytes, kind, metadata, expiration) {
  const sum = await sha256(bytes);
  const meta = metadata == null ? null : JSON.stringify(metadata);
  const exp = expiration ? Math.floor(Number(expiration)) : null;
  const now = Date.now();
  const st = [db.prepare('DELETE FROM kv_chunk WHERE key = ?').bind(key)];
  if (bytes.byteLength <= CHUNK) {
    const val = kind === 'text' ? new TextDecoder().decode(bytes) : bytes.slice().buffer;
    st.push(db.prepare('INSERT OR REPLACE INTO kv (key, kind, value, metadata, expiration, chunks, size, sha, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)')
      .bind(key, kind, val, meta, exp, bytes.byteLength, sum, now));
  } else {
    const n = Math.ceil(bytes.byteLength / CHUNK);
    for (let i = 0; i < n; i++) {
      st.push(db.prepare('INSERT INTO kv_chunk (key, n, data) VALUES (?, ?, ?)').bind(key, i, bytes.slice(i * CHUNK, (i + 1) * CHUNK).buffer));
    }
    st.push(db.prepare('INSERT OR REPLACE INTO kv (key, kind, value, metadata, expiration, chunks, size, sha, updated_at) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?)')
      .bind(key, kind, meta, exp, n, bytes.byteLength, sum, now));
  }
  return st;
}

export function kindOf(key, value) {
  if (BIN.test(key)) return 'bin';
  if (typeof value === 'string') return 'text';
  try { new TextDecoder('utf-8', { fatal: true }).decode(toBytes(value)); return 'text'; } catch (e) { return 'bin'; }
}

async function d1Read(db, key) {
  const row = await db.prepare('SELECT kind, value, metadata, expiration, chunks, size FROM kv WHERE key = ?').bind(key).first();
  if (!row) return null;
  if (row.expiration && row.expiration * 1000 <= Date.now()) return null;
  let bytes;
  if (row.chunks > 0) {
    const r = await db.prepare('SELECT data FROM kv_chunk WHERE key = ? ORDER BY n').bind(key).all();
    bytes = new Uint8Array(row.size);
    let off = 0;
    for (const c of r.results) { const b = blobBytes(c.data); bytes.set(b, off); off += b.byteLength; }
  } else {
    bytes = row.kind === 'text' ? null : blobBytes(row.value);
  }
  return { kind: row.kind, text: row.kind === 'text' && row.chunks === 0 ? String(row.value ?? '') : null, bytes, metadata: row.metadata ? JSON.parse(row.metadata) : null };
}

function shape(rec, type) {
  if (!rec) return null;
  const text = () => (rec.text != null ? rec.text : new TextDecoder().decode(rec.bytes));
  const bytes = () => (rec.bytes != null ? rec.bytes : enc.encode(rec.text));
  if (type === 'json') return JSON.parse(text());
  if (type === 'arrayBuffer') { const b = bytes(); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }
  if (type === 'stream') return new Response(bytes()).body;
  return text();
}
const typeOf = (o) => (typeof o === 'string' ? o : (o && o.type) || 'text');

function d1Store(db) {
  return {
    async get(key, o) { await ensureSchema(db); return shape(await d1Read(db, key), typeOf(o)); },
    // many keys in a few queries (a free-plan request may make at most 50 D1 queries)
    async getMany(keys, o) {
      await ensureSchema(db);
      const out = new Map(), now = Math.floor(Date.now() / 1000);
      for (let i = 0; i < keys.length; i += 90) {
        const part = keys.slice(i, i + 90);
        if (!part.length) continue;
        const r = await db.prepare('SELECT key, kind, value, metadata, expiration, chunks, size FROM kv WHERE key IN (' + part.map(() => '?').join(',') + ')').bind(...part).all();
        for (const row of r.results) {
          if (row.expiration && row.expiration <= now) continue;
          const rec = row.chunks > 0 ? await d1Read(db, row.key)
            : { kind: row.kind, text: row.kind === 'text' ? String(row.value ?? '') : null, bytes: row.kind === 'text' ? null : blobBytes(row.value), metadata: row.metadata ? JSON.parse(row.metadata) : null };
          try { out.set(row.key, shape(rec, typeOf(o))); } catch (e) { out.set(row.key, null); }
        }
      }
      return keys.map((k) => (out.has(k) ? out.get(k) : null));
    },
    async getWithMetadata(key, o) {
      await ensureSchema(db);
      const rec = await d1Read(db, key);
      return { value: shape(rec, typeOf(o)), metadata: rec ? rec.metadata : null };
    },
    async put(key, value, o = {}) {
      await ensureSchema(db);
      const exp = o.expiration || (o.expirationTtl ? Math.floor(Date.now() / 1000) + Number(o.expirationTtl) : null);
      await db.batch(await d1PutStatements(db, key, toBytes(value), kindOf(key, value), o.metadata, exp));
    },
    async delete(key) {
      await ensureSchema(db);
      await db.batch([db.prepare('DELETE FROM kv WHERE key = ?').bind(key), db.prepare('DELETE FROM kv_chunk WHERE key = ?').bind(key)]);
    },
    async list(o = {}) {
      await ensureSchema(db);
      const prefix = o.prefix || '', limit = Math.min(Math.max(Number(o.limit) || 1000, 1), 1000), after = o.cursor || '';
      const now = Math.floor(Date.now() / 1000);
      const r = await db.prepare('SELECT key, metadata, expiration FROM kv WHERE key >= ? AND key < ? AND key > ? AND (expiration IS NULL OR expiration > ?) ORDER BY key LIMIT ?')
        .bind(prefix, prefix + '\uffff', after, now, limit + 1).all();
      const rows = r.results.slice(0, limit);
      const more = r.results.length > limit;
      return {
        keys: rows.map((x) => { const k = { name: x.key }; if (x.expiration) k.expiration = x.expiration; if (x.metadata) k.metadata = JSON.parse(x.metadata); return k; }),
        list_complete: !more,
        cursor: more ? rows[rows.length - 1].key : undefined,
      };
    },
  };
}

// KV and D1 together while the move runs: KV stays the source of truth, D1 gets a copy of every change.
function mirrorStore(kv, db) {
  const d = d1Store(db);
  const copy = async (fn) => { try { await fn(); } catch (e) { console.error('D1 mirror write failed', e && e.message); } };
  return {
    get: (k, o) => kv.get(k, o),
    getMany: (keys, o) => kvGetMany(kv, keys, o),
    getWithMetadata: (k, o) => kv.getWithMetadata(k, o),
    list: (o) => kv.list(o),
    async put(k, v, o) {
      if (v && typeof v === 'object' && typeof v.getReader === 'function') v = await new Response(v).arrayBuffer();
      await kv.put(k, v, o);
      await copy(() => d.put(k, v, o));
    },
    async delete(k) { await kv.delete(k); await copy(() => d.delete(k)); },
  };
}

function kvGetMany(kv, keys, o) {
  return Promise.all(keys.map((k) => kv.get(k, o).catch(() => null)));
}

const cache = new WeakMap();
// db(env): the store every function uses in place of env.SUBMISSIONS. Null when no storage is bound.
export function db(env) {
  if (!env || (!env.SUBMISSIONS && !env.DB)) return null;
  let s = cache.get(env);
  if (s) return s;
  const pick = async () => {
    const m = await backend(env);
    if (m === 'd1') return d1Store(env.DB);
    if (m === 'mirror') return env.SUBMISSIONS ? mirrorStore(env.SUBMISSIONS, env.DB) : d1Store(env.DB);
    return env.SUBMISSIONS;
  };
  s = {
    get: async (k, o) => (await pick()).get(k, o),
    getMany: async (keys, o) => { const st = await pick(); return st.getMany ? st.getMany(keys, o) : kvGetMany(st, keys, o); },
    getWithMetadata: async (k, o) => (await pick()).getWithMetadata(k, o),
    put: async (k, v, o) => (await pick()).put(k, v, o),
    delete: async (k) => (await pick()).delete(k),
    list: async (o) => (await pick()).list(o),
  };
  cache.set(env, s);
  return s;
}
