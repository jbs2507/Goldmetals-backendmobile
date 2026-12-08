// Prueba la parte de db.js que protege de conexiones "dormidas", con un pool FALSO (no toca ninguna base).
process.env.NODE_ENV = 'test';
process.env.TEST_DB_MODE = 'postgres';
process.env.TEST_DB_HOST = 'falso.local';
process.env.TEST_DB_USER = 'u';
process.env.TEST_DB_PASSWORD = 'p';

const test = require('node:test');
const assert = require('node:assert/strict');
const pg = require('pg');

let config = null;
let guion = []; // respuestas que irá dando el pool falso: Error para fallar, o un resultado
const sqls = [];
class PoolFalso {
  constructor(c) { config = c; }
  on() {}
  async end() {}
  async query(sql) {
    sqls.push(sql);
    if (/to_regclass/.test(sql)) return { rows: [{ tabla: 'usuarios' }] };
    if (sql === 'SELECT 1') return { rows: [{}] };
    const paso = guion.shift();
    if (paso instanceof Error) throw paso;
    return paso || { rows: [{ ok: true }] };
  }
}
pg.Pool = PoolFalso; // db.js toma el Pool de aquí al cargarse

const db = require('../src/config/db');
const { DuplicadoError } = require('../src/errors');

test.before(() => db.conectar());
test.after(() => db.desconectar());

const llamadasDe = (patron) => sqls.filter((s) => patron.test(s)).length;
const caida = (msg) => Object.assign(new Error(msg), { code: undefined });

test('el pool descarta conexiones ociosas pronto y corta consultas que no responden', () => {
  assert.ok(config.idleTimeoutMillis <= 60 * 1000, 'las conexiones ociosas deben descartarse en menos de un minuto');
  assert.ok(config.query_timeout > 0 && config.query_timeout <= 15000, 'query_timeout debe estar puesto');
  assert.equal(config.keepAlive, true);
  assert.ok(!config.min, 'no se guardan conexiones "para siempre" (pueden morir en silencio)');
});

test('una lectura que falla por conexión caída se repite una vez y funciona', async () => {
  guion = [caida('Connection terminated unexpectedly'), { rows: [{ id: 7 }] }];
  const antes = llamadasDe(/FROM usuarios/);
  const r = await db.query('SELECT * FROM usuarios WHERE id = $1', [7]);
  assert.equal(r.rows[0].id, 7);
  assert.equal(llamadasDe(/FROM usuarios/) - antes, 2);
});

test('una lectura que no responde a tiempo (query timeout) también se repite', async () => {
  guion = [caida('Query read timeout'), { rows: [{ id: 1 }] }];
  assert.equal((await db.query('SELECT 1 + 1 AS x')).rows[0].id, 1);
});

test('si el reintento también falla, el error sale (no se queda en bucle)', async () => {
  guion = [caida('Connection terminated unexpectedly'), caida('Connection terminated unexpectedly')];
  await assert.rejects(db.query('SELECT * FROM roles'), /Connection terminated/);
});

test('las escrituras NUNCA se repiten solas', async () => {
  guion = [caida('Connection terminated unexpectedly'), { rows: [{}] }];
  const antes = llamadasDe(/INSERT INTO clientes/);
  await assert.rejects(db.query('INSERT INTO clientes (nombre) VALUES ($1)', ['x']), /Connection terminated/);
  assert.equal(llamadasDe(/INSERT INTO clientes/) - antes, 1);
});

test('los errores normales no se reintentan y los de duplicado se traducen', async () => {
  guion = [Object.assign(new Error('syntax error'), { code: '42601' }), { rows: [] }];
  const antes = llamadasDe(/FROM t/);
  await assert.rejects(db.query('SELECT * FROM t'), /syntax error/);
  assert.equal(llamadasDe(/FROM t/) - antes, 1);

  guion = [Object.assign(new Error('dup'), { code: '23505' })];
  await assert.rejects(db.query('INSERT INTO t VALUES (1)'), (e) => e instanceof DuplicadoError);
});
