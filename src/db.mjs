import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { distance } from './util.mjs';

// PostgreSQL and SQLite use the same keys, amounts and date representations.
const migrations = ['001', '002', '003', '004', '005', '006', '007', '008', '009', '010', '011', '012', '013'];
const script = name => readFileSync(new URL('../db/' + name + '.sql', import.meta.url), 'utf8');

// Solo durante el relevo 011 → 013. El propietario prepara el DDL aditivo y
// deja la huella de los scripts en la misma transacción. La versión previa
// aún puede reiniciar hasta que se confirme el relevo. El rol de la app no
// escribe el historial de migraciones ni puede cambiar el comentario.
export function marcaPreparacion(){
  const sql=['012','012-postgis','013','013-postgis'].map(name=>script(name).replaceAll('\r\n','\n').trim()).join('\n')
  return 'dalego:011-013:'+createHash('sha256').update(sql).digest('hex')
}
export async function esquemaPreparado(tx,applied){
  if(tx.dialect!=='postgres'||applied.length!==11||applied.at(-1)!=='011'||migrations.at(-1)!=='013')return false
  const row=await tx.get("SELECT obj_description(to_regclass('public.verification_scope'),'pg_class') AS marker")
  return row?.marker===marcaPreparacion()
}

async function migrate(tx, exec) {
  // A pre-migrated PG database can run with a DML-only application role.
  if (tx.dialect !== 'postgres' || !(await tx.get("SELECT to_regclass('schema_versions') AS name")).name) {
    await exec('CREATE TABLE IF NOT EXISTS schema_versions (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  }
  const applied = (await tx.all('SELECT version FROM schema_versions ORDER BY version')).map(r => r.version);
  if (applied.some((v, i) => migrations[i] !== v)) throw new Error('Versión de base incompatible');
  if (await esquemaPreparado(tx,applied)) return;
  for (const version of migrations.slice(applied.length)) {
    const sql = script(version);
    if (tx.dialect === 'postgres') {
      await exec(sql);
      await exec(script(version + '-postgis'));
    } else {
      // STRICT limits financial columns to integral values on the local engine.
      await exec(sql.replaceAll('BIGINT', 'INTEGER').replaceAll('DOUBLE PRECISION', 'REAL')
        .replace(/^-- @sqlite /gm, '')
        .replace(/^\);$/gm, ') STRICT;'));
      await exec(script(version + '-sqlite'));
    }
    await tx.run('INSERT INTO schema_versions (version, applied_at) VALUES (?, ?)', version, new Date().toISOString());
  }
}

function withGeo(adapter) {
  adapter.nearby = async (lat, lon) => {
    if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180) {
      throw new RangeError('Coordenadas inválidas');
    }
    if (adapter.dialect === 'sqlite') {
      const candidates = await adapter.all('SELECT id, lat, lon, radius_km FROM providers ORDER BY id');
      return candidates.filter(p => distance(lat, lon, p.lat, p.lon) <= p.radius_km).map(p => p.id);
    }
    // A global range lets GiST narrow candidates before the per-provider distance check.
    const rows = await adapter.all(`
      WITH target AS (SELECT ST_SetSRID(ST_MakePoint(?, ?), 4326)::geography AS point)
      SELECT p.id FROM providers p CROSS JOIN target t
      WHERE ST_DWithin(ST_SetSRID(ST_MakePoint(p.lon, p.lat), 4326)::geography, t.point,
                       (SELECT MAX(radius_km) * 1000 FROM providers), false)
        AND ST_DWithin(ST_SetSRID(ST_MakePoint(p.lon, p.lat), 4326)::geography, t.point,
                       p.radius_km * 1000, false)
      ORDER BY p.id`, lon, lat);
    return rows.map(p => p.id);
  };
  return adapter;
}

function safeInt(value) {
  const n = Number(value);
  if (!Number.isSafeInteger(n)) throw new RangeError('El entero excede la precisión admitida');
  return n;
}

function validateArgs(args) {
  for (const item of args) {
    if (item === undefined) throw new TypeError('Usá null para representar SQL NULL');
    if (typeof item === 'number' && !Number.isFinite(item)) throw new RangeError('Número inválido');
    if (Number.isInteger(item) || typeof item === 'bigint') safeInt(item);
  }
}

function sqliteAdapter(db) {
  function prepare(sql, args) {
    validateArgs(args);
    return db.prepare(sql);
  }
  return {
    dialect: 'sqlite',
    async all(sql, ...args) {
      return prepare(sql, args).all(...args).map(row => ({ ...row }));
    },
    async get(sql, ...args) {
      const row = prepare(sql, args).get(...args);
      return row && { ...row };
    },
    async run(sql, ...args) {
      return { changes: prepare(sql, args).run(...args).changes };
    }
  };
}

function pgAdapter(client) {
  async function query(sql, args) {
    validateArgs(args);
    let count = 0;
    // Application SQL uses anonymous placeholders outside quoted strings.
    const text = sql.replace(/'(?:''|[^'])*'|"(?:""|[^"])*"|--[^\n]*|\/\*[\s\S]*?\*\/|\?/g,
      token => token === '?' ? '$' + (++count) : token);
    if (args.length !== count) throw new Error('Cantidad incorrecta de parámetros SQL');
    const result = await client.query(text, args);
    // Keep node-postgres defaults outside this adapter and guard int8 / SUM(bigint).
    for (const { name, dataTypeID } of result.fields) {
      if (dataTypeID !== 20 && dataTypeID !== 1700) continue;
      for (const row of result.rows) {
        if (row[name] != null && /^-?\d+$/.test(row[name])) row[name] = safeInt(row[name]);
      }
    }
    return result;
  }
  return {
    dialect: 'postgres',
    async all(sql, ...args) { return (await query(sql, args)).rows; },
    async get(sql, ...args) { return (await query(sql, args)).rows[0]; },
    async run(sql, ...args) { return { changes: (await query(sql, args)).rowCount }; }
  };
}

// Bind transaction methods to the callback lifetime and prevent recursive use of
// the outer handle (would otherwise deadlock the queue or escape the transaction).
function transactionGuard() {
  const context = new AsyncLocalStorage();
  return {
    check() {
      if (context.getStore()?.active) throw new Error('Usá tx dentro de transaction()');
    },
    async invoke(adapter, fn) {
      const state = { active: true };
      const tx = { dialect: adapter.dialect };
      for (const method of ['get', 'all', 'run', 'nearby']) {
        tx[method] = async (...args) => {
          if (!state.active) throw new Error('La transacción terminó');
          return adapter[method](...args);
        };
      }
      try {
        return await context.run(state, fn, tx);
      } finally {
        state.active = false;
      }
    }
  };
}

async function openLocal(filename) {
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
  const local = new DatabaseSync(filename, { timeout: 5000 });
  const adapter = withGeo(sqliteAdapter(local));
  const guard = transactionGuard();
  let tail = Promise.resolve();
  // Queue reads too, so no request observes another request's uncommitted data.
  function queue(fn) {
    guard.check();
    const next = tail.then(fn);
    tail = next.catch(() => {});
    return next;
  }
  const db = {
    dialect: adapter.dialect,
    transaction: fn => queue(async () => {
      local.exec('BEGIN IMMEDIATE');
      try {
        const result = await guard.invoke(adapter, fn);
        local.exec('COMMIT');
        return result;
      } catch (err) {
        if (local.isTransaction) local.exec('ROLLBACK');
        throw err;
      }
    }),
    close: () => queue(() => local.close())
  };
  for (const method of ['get', 'all', 'run', 'nearby']) {
    db[method] = async (...args) => queue(() => adapter[method](...args));
  }
  try {
    local.exec('PRAGMA foreign_keys=ON; PRAGMA recursive_triggers=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL');
    await db.transaction(tx => migrate(tx, sql => local.exec(sql)));
    return db;
  } catch (err) {
    local.close();
    throw err;
  }
}

async function openPostgres(url) {
  const pg = await import('pg').catch(err => {
    throw new Error('DATABASE_URL requiere el controlador pg instalado', { cause: err });
  });
  const pool = new pg.default.Pool({ connectionString: url, connectionTimeoutMillis: 10000 });
  pool.on('error', () => console.error('Se perdió una conexión inactiva de PostgreSQL'));
  const guard = transactionGuard();
  const reader = withGeo(pgAdapter(pool));
  async function transaction(fn) {
    guard.check();
    const client = await pool.connect();
    let discard = false;
    try {
      await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      await client.query("SET LOCAL lock_timeout = '10s'");
      // All app instances serialize pilot writes. READ COMMITTED sees the prior
      // writer's changes after the advisory lock becomes available.
      await client.query('SELECT pg_advisory_xact_lock(705114, 1)');
      const result = await guard.invoke(withGeo(pgAdapter(client)), tx => fn(tx, client));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch { discard = true; }
      throw err;
    } finally {
      client.release(discard);
    }
  }
  try {
    await transaction((tx, client) => migrate(tx, sql => client.query(sql)));
  } catch (err) {
    await pool.end();
    throw err;
  }
  const db = {
    dialect: reader.dialect,
    transaction: fn => transaction(tx => fn(tx)),
    run: (...args) => transaction(tx => tx.run(...args)),
    close: async () => { guard.check(); await pool.end(); }
  };
  for (const method of ['get', 'all', 'nearby']) {
    db[method] = async (...args) => { guard.check(); return reader[method](...args); };
  }
  return db;
}

export async function openDb({
  filename = process.env.DB_FILE || 'data/auxilio.sqlite',
  url = process.env.DATABASE_URL || ''
} = {}) {
  return url ? openPostgres(url) : openLocal(filename);
}
