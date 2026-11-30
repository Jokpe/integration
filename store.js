/* JEKPE storage adapters. Every record is stored as (collection, key) -> JSON document.
   - JSON file  : default, zero setup (development / small pilots)
   - PostgreSQL : set DATABASE_URL (and `npm install`) for durable, production storage.
   Interface: load() -> { collection: [records] } · save(changes, snapshot) · close()
   `changes` = [{ col, key, rec }] (rec === null means delete). Writes are batched into one transaction. */
const fs = require('fs'), path = require('path');

function jsonStore(dir) {
  const f = path.join(dir, 'db.json'); let timer, snap;
  const write = () => { clearTimeout(timer); timer = null; if (!snap) return; fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(snap())); fs.renameSync(f + '.tmp', f); };
  return {
    name: 'JSON file (' + f + ')',
    async load() { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return {}; } },
    async save(_changes, snapshot) { snap = snapshot; clearTimeout(timer); timer = setTimeout(write, 150); },
    async close() { if (timer) write(); }
  };
}

async function pgStore(url, injectedPool) {
  const pool = injectedPool || new (require('pg').Pool)({ connectionString: url, max: +process.env.PG_POOL || 10, ssl: process.env.PGSSL === 'require' ? { rejectUnauthorized: false } : undefined });
  await pool.query('CREATE TABLE IF NOT EXISTS records (col text NOT NULL, key text NOT NULL, data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (col, key))');
  await pool.query('CREATE INDEX IF NOT EXISTS records_col_idx ON records (col)');
  return {
    name: 'PostgreSQL',
    async load() {
      const { rows } = await pool.query('SELECT col, data FROM records'), out = {};
      for (const r of rows) (out[r.col] || (out[r.col] = [])).push(r.data);
      return out;
    },
    async save(changes) {
      const up = changes.filter(c => c.rec), del = changes.filter(c => !c.rec); if (!up.length && !del.length) return;
      const cl = await pool.connect();
      try {
        await cl.query('BEGIN');
        if (up.length) await cl.query('INSERT INTO records (col, key, data) SELECT * FROM unnest($1::text[], $2::text[], $3::jsonb[]) ON CONFLICT (col, key) DO UPDATE SET data = EXCLUDED.data, updated_at = now()', [up.map(c => c.col), up.map(c => c.key), up.map(c => JSON.stringify(c.rec))]);
        if (del.length) await cl.query('DELETE FROM records WHERE (col, key) IN (SELECT * FROM unnest($1::text[], $2::text[]))', [del.map(c => c.col), del.map(c => c.key)]);
        await cl.query('COMMIT');
      } catch (e) { await cl.query('ROLLBACK'); throw e; } finally { cl.release(); }
    },
    close: () => pool.end()
  };
}

async function open(dataDir) {
  if (process.env.DATABASE_URL) {
    try { require.resolve('pg'); } catch { throw new Error('DATABASE_URL is set but the "pg" package is missing. Run: npm install'); }
    return pgStore(process.env.DATABASE_URL);
  }
  return jsonStore(dataDir);
}
module.exports = { open, jsonStore, pgStore };
