import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { openDb } from '../src/db.mjs';
import { localidades } from '../public/territorio.js';
import { randomUUID } from 'node:crypto';

async function local(t) {
  const db = await openDb({ filename: ':memory:', url: '' });
  t.after(() => db.close());
  return db;
}

test('SQLite aplica el esquema una sola vez y conserva los datos tras reiniciar', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'pulso-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const config = { filename: join(dir, 'db.sqlite'), url: '' };
  const backup = join(dir, 'backup.sqlite');
  const first = await openDb(config);
  let versions;
  try {
    assert.equal(first.dialect, 'sqlite');
    versions = await first.all('SELECT * FROM schema_versions');
    assert.ok(versions.length > 0);
    assert.equal((await first.get('PRAGMA foreign_keys')).foreign_keys, 1);
    await first.run('CREATE TABLE example (amount INTEGER NOT NULL) STRICT');
    assert.deepEqual(await first.run('INSERT INTO example VALUES (?)', Number.MAX_SAFE_INTEGER), { changes: 1 });
    await assert.rejects(first.run('INSERT INTO example VALUES (?)', 0.4));
    await assert.rejects(first.run('INSERT INTO example VALUES (?)', Number.MAX_SAFE_INTEGER + 1));
    await assert.rejects(first.run('INSERT INTO example VALUES (?)', null));
    await first.run('VACUUM INTO ?', backup);
  } finally {
    await first.close();
  }
  const second = await openDb(config);
  try {
    assert.deepEqual(await second.all('SELECT * FROM schema_versions'), versions);
    assert.deepEqual(await second.all('SELECT * FROM example'), [{ amount: Number.MAX_SAFE_INTEGER }]);
    assert.deepEqual(await second.all('PRAGMA foreign_key_check'), []);
  } finally {
    await second.close();
  }
  const restored = await openDb({ filename: backup, url: '' });
  try {
    assert.equal((await restored.get('PRAGMA integrity_check')).integrity_check, 'ok');
    assert.deepEqual(await restored.all('PRAGMA foreign_key_check'), []);
    assert.deepEqual(await restored.all('SELECT * FROM example'), [{ amount: Number.MAX_SAFE_INTEGER }]);
  } finally {
    await restored.close();
  }
});

test('Transacciones concurrentes y lecturas quedan aisladas del rollback', async t => {
  const db = await local(t);
  await db.run('CREATE TABLE counter (n INTEGER NOT NULL)');
  await db.run('INSERT INTO counter VALUES (0)');
  let leakedTx;
  const rollback = assert.rejects(db.transaction(async tx => {
    leakedTx = tx;
    await tx.run('UPDATE counter SET n = 99');
    await delay(5);
    throw new Error('Interrumpida');
  }), /Interrumpida/);
  const observer = db.get('SELECT n FROM counter');
  const increment = () => db.transaction(async tx => {
    const { n } = await tx.get('SELECT n FROM counter');
    await delay(1);
    await tx.run('UPDATE counter SET n = ?', n + 1);
  });
  await Promise.all([rollback, observer, increment(), increment(), increment()]);
  assert.deepEqual(await observer, { n: 0 });
  assert.deepEqual(await db.get('SELECT n FROM counter'), { n: 3 });
  await assert.rejects(leakedTx.get('SELECT 1'), /terminó/);
  await assert.rejects(db.transaction(() => db.get('SELECT 1')), /Usá tx/);
  assert.equal(await db.get('SELECT 1 WHERE 1 = 0'), undefined);
});

async function seed(tx) {
  const driver = randomUUID(), provider = randomUUID(), zone = randomUUID();
  const job = randomUUID(), quote = randomUUID(), stamp = new Date().toISOString();
  for (const [id, role] of [[driver, 'driver'], [provider, 'provider']]) {
    await tx.run('INSERT INTO users(id,role,name,phone,password_hash,created_at) VALUES (?,?,?,?,?,?)',
      id, role, role, id, 'fixture', stamp);
  }
  await tx.run(`INSERT INTO zones(id,name,department,province,country,lat,lon,radius_km,active)
    VALUES (?,?,'Tafí Viejo','Tucumán','Argentina',-26.8,-65.2,10,1)`, zone, zone);
  await tx.run(`INSERT INTO providers(id,services,zone_id,lat,lon,radius_km,schedule,available,approved,bio)
    VALUES (?,'["tire"]',?,-26.8,-65.2,1,'',1,1,'')`, provider, zone);
  await tx.run('INSERT INTO subscriptions(provider_id,terms,created_at) VALUES (?,?,?)', provider, '{}', stamp);
  await tx.run(`INSERT INTO jobs(id,driver_id,zone_id,service,vehicle,description,address,lat,lon,status,created_at,updated_at)
    VALUES (?,?,?,'tire','Vehículo','Prueba','Referencia',-26.801,-65.2,'open',?,?)`, job, driver, zone, stamp, stamp);
  await tx.run(`INSERT INTO quotes(id,job_id,provider_id,travel,labor,extra,materials,parts,other,note,eta_min,created_at)
    VALUES (?,?,?,1000000,2500000,0,0,1500000,0,'',15,?)`, quote, job, provider, stamp);
  await tx.run(`UPDATE jobs SET status = 'accepted', provider_id = ?, quote_id = ? WHERE id = ?`, provider, quote, job);
  await tx.run(`INSERT INTO contracts(job_id,quote_id,provider_id,total,base,commission,terms,payment,created_at)
    VALUES (?,?,?,5000000,3500000,350000,?,'cash',?)`, job, quote, provider, '{"commission_bps":1000}', stamp);
  return { job, quote, provider, driver, zone, stamp };
}

test('SQLite 002 a 013 conserva el contrato y el cargo, sin inventar la movilidad ni el destino', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'pulso-movilidad-'));
  const filename = join(dir, 'anterior.sqlite');
  let db;
  t.after(async () => {
    await db?.close();
    await rm(dir, { recursive: true, force: true });
  });
  const sql = name => readFile(new URL('../db/' + name + '.sql', import.meta.url), 'utf8');
  const old = new DatabaseSync(filename);
  let before, data;
  try {
    old.exec('PRAGMA foreign_keys=ON; PRAGMA recursive_triggers=ON');
    old.exec('CREATE TABLE schema_versions(version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
    const run = (query, ...args) => old.prepare(query).run(...args);
    for (const version of ['001', '002']) {
      old.exec((await sql(version)).replaceAll('BIGINT', 'INTEGER').replaceAll('DOUBLE PRECISION', 'REAL')
        .replace(/^-- @sqlite /gm, '').replace(/^\);$/gm, ') STRICT;'));
      old.exec(await sql(version + '-sqlite'));
      run('INSERT INTO schema_versions VALUES (?,?)', version, new Date().toISOString());
    }
    data = await seed({ run });
    const { job, driver, provider, stamp } = data;
    run("UPDATE jobs SET status='completed', vehicle='Moto 110' WHERE id=?", job);
    run('INSERT INTO job_requests(driver_id,request_id,job_id) VALUES (?,?,?)', driver, randomUUID(), job);
    run(`INSERT INTO ledger(id,job_id,provider_id,amount,kind,note,created_at)
      VALUES (?,?,?,350000,'charge','Comisión anterior',?)`, randomUUID(), job, provider, stamp);
    before = Object.fromEntries(['jobs','providers','quotes','contracts','ledger','job_requests'].map(table =>
      [table, { ...old.prepare('SELECT * FROM ' + table).get() }]));
  } finally {
    old.close();
  }
  const { job, driver, provider, zone, stamp } = data;
  db = await openDb({ filename, url: '' });
  assert.deepEqual((await db.all('SELECT version FROM schema_versions ORDER BY version')).map(r => r.version),
    ['001','002','003','004','005','006','007','008','009','010','011','012','013']);
  assert.deepEqual(await db.all('SELECT * FROM pilot_consents'), []);
  assert.deepEqual(await db.all('SELECT * FROM pilot_marketing'), []);
  const defaults = {
    jobs: { vehicle_type: 'unspecified', destination_address:null, destination_lat:null, destination_lon:null, route_m:null },
    providers: { vehicle_types: '["car"]', transport: 'unspecified', documentation:null },
    quotes: { transport: 'unspecified', distance_km:null },
  };
  for (const [table, row] of Object.entries(before)) {
    assert.deepEqual(await db.all('SELECT * FROM ' + table), [{ ...row, ...defaults[table] }], table);
  }
  await assert.rejects(db.run("UPDATE jobs SET vehicle_type='moto' WHERE id=?", job), /inmutable/);
  await assert.rejects(db.run("UPDATE jobs SET address='Otro origen' WHERE id=?", job), /inmutable/);
  await assert.rejects(db.run('UPDATE jobs SET destination_lat=-26.9 WHERE id=?', job), /inmutable/);
  assert.equal((await db.get('SELECT dni_hash FROM users WHERE id=?',driver)).dni_hash,null);
  await assert.rejects(db.run("UPDATE providers SET vehicle_types='[]' WHERE id=?", provider), /CHECK/);
  await assert.rejects(db.run("UPDATE providers SET transport='inválido' WHERE id=?", provider), /CHECK/);
  await db.run(`UPDATE providers SET vehicle_types='["car","moto"]',transport='moto' WHERE id=?`, provider);
  assert.equal((await db.get('SELECT transport FROM quotes WHERE job_id=?', job)).transport, 'unspecified');

  // Una oferta sin contrato debe conservar por sí misma el medio con el que se cotizó.
  const open = randomUUID(), offer = randomUUID();
  const request = type => db.run(`INSERT INTO jobs
    (id,driver_id,zone_id,service,vehicle,description,address,lat,lon,status,created_at,updated_at,vehicle_type)
    VALUES (?,?,?,'maintenance','Moto 110','Service','Referencia',-26.8,-65.2,'open',?,?,?)`,
    open, driver, zone, stamp, stamp, type);
  const quote = transport => db.run(`INSERT INTO quotes
    (id,job_id,provider_id,travel,labor,extra,materials,parts,other,note,eta_min,created_at,transport)
    VALUES (?,?,?,1000,2000,0,0,0,0,'',15,?,?)`, offer, open, provider, stamp, transport);
  await assert.rejects(request('inválido'), /CHECK/);
  await request('moto');
  await assert.rejects(quote('inválido'), /CHECK/);
  await quote('moto');
  await assert.rejects(db.run("UPDATE jobs SET vehicle_type='car' WHERE id=?", open), /inmutable/);
  await assert.rejects(db.run("UPDATE quotes SET transport='van' WHERE id=?", offer), /inmutable/);
  await assert.rejects(db.run('UPDATE quotes SET distance_km=99 WHERE id=?',offer), /inmutable/);
  assert.deepEqual(await db.all('PRAGMA foreign_key_check'), []);
  assert.equal((await db.get('PRAGMA integrity_check')).integrity_check, 'ok');
});

async function checkGeo(db, provider) {
  assert.ok((await db.nearby(-26.801, -65.2)).includes(provider));
  assert.ok(!(await db.nearby(-26.81, -65.2)).includes(provider));
  assert.ok(!(await db.nearby(-65.2, -26.8)).includes(provider));
  await assert.rejects(db.nearby(-91, 0), /Coordenadas/);
  await assert.rejects(db.nearby(0, NaN), /Coordenadas/);
}

test('Los límites de zona de la agenda coinciden con las localidades de ambos motores', async () => {
  for (const dialect of ['sqlite', 'postgis']) {
    const sql = await readFile(new URL('../db/011-' + dialect + '.sql', import.meta.url), 'utf8');
    const list = sql.match(/CHECK\s*\(\s*zone\s+IN\s*\(([^)]+)\)\s*\)/i)[1];
    const names = [...list.matchAll(/'((?:''|[^'])*)'/g)].map(match => match[1].replaceAll("''", "'"));
    assert.deepEqual(names.sort(), Object.keys(localidades).sort(), dialect);
  }
});

test('SQLite 010 a 011 conserva fichas, historial de permisos y restricciones, sin presumir asistencia móvil', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'dalego-captacion-'));
  const filename = join(dir, 'anterior.sqlite');
  let db;
  t.after(async () => {
    await db?.close();
    await rm(dir, { recursive: true, force: true });
  });
  const sql = name => readFile(new URL('../db/' + name + '.sql', import.meta.url), 'utf8');
  const old = new DatabaseSync(filename);
  const stamp = '2025-08-01T12:00:00.000Z';
  const id = randomUUID(), actor = randomUUID();
  let before, history;
  try {
    old.exec('PRAGMA foreign_keys=ON; PRAGMA recursive_triggers=ON');
    old.exec('CREATE TABLE schema_versions(version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
    const run = (query, ...args) => old.prepare(query).run(...args);
    for (const version of ['001','002','003','004','005','006','007','008','009','010']) {
      old.exec((await sql(version)).replaceAll('BIGINT', 'INTEGER').replaceAll('DOUBLE PRECISION', 'REAL')
        .replace(/^-- @sqlite /gm, '').replace(/^\);$/gm, ') STRICT;'));
      old.exec(await sql(version + '-sqlite'));
      run('INSERT INTO schema_versions VALUES (?,?)', version, stamp);
    }
    run("INSERT INTO users(id,role,name,phone,password_hash,created_at) VALUES (?,'admin','Prueba','3810000000','hash',?)", actor, stamp);
    run(`INSERT INTO prospects(id,name,zone,category,address,phone,source,wa,stage,notes,followup,revision,created_at,updated_at)
      VALUES (?,'Taller de prueba','Centro','motos','Calle de prueba','3810000001','https://example.invalid/',1,
        'verificado','Revisar','2025-08-04',3,?,?)`, id, stamp, '2025-08-02T12:00:00.000Z');
    run(`INSERT INTO prospect_permissions VALUES
      (?,2,'ambos','visita','2025-08-01',?,?,'piloto_prestadores'),
      (?,3,'ninguno','retiro','2025-08-02',?,?,'piloto_prestadores')`,
      id, stamp, actor, id, '2025-08-02T12:00:00.000Z', actor);
    before = { ...old.prepare('SELECT * FROM prospects').get() };
    history = old.prepare('SELECT * FROM prospect_permissions ORDER BY revision').all().map(row => ({ ...row }));
  } finally {
    old.close();
  }
  db = await openDb({ filename, url: '' });
  assert.deepEqual(await db.all('SELECT * FROM prospects'), [{ ...before, mobile_since: '' }]);
  assert.deepEqual(await db.all('SELECT * FROM prospect_permissions ORDER BY revision'), history);
  assert.deepEqual(await db.all('PRAGMA foreign_key_check'), []);
  assert.equal((await db.get('PRAGMA integrity_check')).integrity_check, 'ok');
  for (const table of ['prospects', 'prospect_permissions']) {
    assert.equal((await db.get('SELECT strict FROM pragma_table_list WHERE name=?', table)).strict, 1);
  }
  const indexes = await db.all("SELECT name FROM pragma_index_list('prospects') WHERE origin='c' ORDER BY name");
  assert.deepEqual(indexes.map(row => row.name), ['prospects_stage_followup', 'prospects_zone_category']);
  await assert.rejects(db.run('DELETE FROM prospects'), /FOREIGN KEY/);
  await assert.rejects(db.run('DELETE FROM prospect_permissions'), /inmutable/);
  await assert.rejects(db.run("UPDATE prospect_permissions SET channel='ambos'"), /inmutable/);
  await assert.rejects(db.run("UPDATE prospects SET phone='381000000X'"), /Teléfono inválido/);
  await assert.rejects(db.run(`INSERT INTO prospects(id,name,zone,category,phone,wa,created_at,updated_at)
      VALUES (?,'Otra ficha','Concepción','motos','386500000X',0,?,?)`, randomUUID(), stamp, stamp), /Teléfono inválido/);
  await assert.rejects(db.run("UPDATE prospects SET zone='Córdoba'"), /CHECK/);
  await assert.rejects(db.run("UPDATE prospects SET mobile_since='ayer'"), /CHECK/);
  await db.run("UPDATE prospects SET zone='Concepción', mobile_since=?", stamp);
  await assert.rejects(db.run("UPDATE prospects SET stage='registrado'"), /CHECK/);
  assert.deepEqual(await db.get('SELECT zone,mobile_since FROM prospects'), { zone: 'Concepción', mobile_since: stamp });
});

test('La búsqueda aplica el radio del prestador en kilómetros y valida ejes', async t => {
  const db = await local(t);
  const { provider } = await db.transaction(seed);
  await checkGeo(db, provider);
  await db.transaction(async tx => {
    await tx.run('UPDATE providers SET radius_km = ? WHERE id = ?', 2, provider);
    assert.deepEqual(await tx.nearby(-26.81, -65.2), [provider]);
  });
});

test('Integridad del contrato, desglose aceptado, registro económico y auditoría', async t => {
  const db = await local(t);
  const { provider, stamp, job, quote } = await db.transaction(seed);
  await assert.rejects(db.run('UPDATE jobs SET quote_id = ? WHERE id = ?', randomUUID(), job), /FOREIGN KEY/);
  await assert.rejects(db.run('UPDATE quotes SET travel = 1 WHERE id = ?', quote), /inmutable/);
  await db.run('INSERT INTO audit VALUES (?,?,?,?,?)', randomUUID(), provider, 'example', '{}', stamp);
  await db.run("UPDATE jobs SET status = 'completed' WHERE id = ?", job);
  const entry = (id, amount, kind) => db.run(
    'INSERT INTO ledger(id,job_id,provider_id,amount,kind,note,created_at) VALUES (?,?,?,?,?,?,?)',
    randomUUID(), id, provider, amount, kind, '', stamp);
  await assert.rejects(entry(job, 350001, 'charge'), /FOREIGN KEY/);
  await entry(job, 350000, 'charge');
  await assert.rejects(entry(job, 350000, 'charge'), /UNIQUE/);
  await assert.rejects(entry(null, 250, 'payment'), /CHECK/);
  await assert.rejects(entry(null, -0.3, 'payment'), /INTEGER/);
  await entry(null, -50000, 'payment');
  await entry(null, -300000, 'payment');
  assert.equal((await db.get('SELECT SUM(amount) AS balance FROM ledger')).balance, 0);
  for (const table of ['contracts', 'subscriptions', 'audit', 'ledger']) {
    await assert.rejects(db.run('UPDATE ' + table + ' SET created_at = ?', stamp), /inmutable/);
    await assert.rejects(db.run('DELETE FROM ' + table), /inmutable/);
  }
  await assert.rejects(db.run('INSERT OR REPLACE INTO contracts SELECT * FROM contracts'), /inmutable/);
  assert.deepEqual(await db.all('PRAGMA foreign_key_check'), []);
});

// Optional local integration. Never obtain a test database from DATABASE_URL.
if (process.env.DaleGo_TEST_DATABASE_URL) {
  test('PostgreSQL + PostGIS local: migración, consulta espacial y rollback', async t => {
    const url = new URL(process.env.DaleGo_TEST_DATABASE_URL);
    assert.ok(['postgres:', 'postgresql:'].includes(url.protocol) &&
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
      /^\/pulso_test_[a-z0-9_]+$/.test(url.pathname) && !url.search,
    'Usá una base local pulso_test_* con URL sin parámetros.');
    const db = await openDb({ url: url.href });
    t.after(() => db.close());
    let jobId;
    await assert.rejects(db.transaction(async tx => {
      const { provider, job } = await seed(tx);
      jobId = job;
      await checkGeo(tx, provider);
      const sums = await tx.get('SELECT SUM(total) AS total FROM contracts WHERE job_id = ?', job);
      assert.equal(sums.total, 5000000);
      throw new Error('Deshacer datos descartables');
    }), /Deshacer datos descartables/);
    assert.equal(await db.get('SELECT id FROM jobs WHERE id = ?', jobId), undefined);
  });
}
