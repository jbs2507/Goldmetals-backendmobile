const { AsyncLocalStorage } = require('node:async_hooks');
const { Pool, types } = require('pg');
const env = require('./env');
const { DuplicadoError, ConflictoError } = require('../errors');

// Las fechas se guardan en UTC en columnas TIMESTAMP (sin zona): se leen como UTC.
// Las columnas DATE se devuelven como texto "YYYY-MM-DD" (sin corrimientos de zona horaria).
types.setTypeParser(1114, (v) => new Date(`${v.replace(' ', 'T')}Z`));
types.setTypeParser(1082, (v) => v);

let pool = null;
// Guarda la conexión de la transacción en curso, para que los modelos la usen sin pasarla de mano en mano.
const almacen = new AsyncLocalStorage();

/** Convierte los errores típicos de Postgres en errores de la aplicación (409). */
function traducirError(e) {
  if (e && e.code === '23505') return new DuplicadoError('Ya existe un registro con esos datos');
  if (e && e.code === '23503') {
    return new ConflictoError('La operación choca con registros relacionados (el registro está en uso o referencia algo que no existe)');
  }
  return e;
}

const esLocal = (host) => ['localhost', '127.0.0.1', '::1'].includes(host);

/** Mensajes claros para los fallos de conexión más comunes. */
function explicarError(e) {
  if (e.code === '28P01') return new Error('La contraseña de la base de datos es incorrecta (revisa DB_PASSWORD en el .env)');
  if (/tenant or user not found/i.test(e.message)) return new Error('Usuario o host de la base incorrectos (revisa DB_USER y DB_HOST en el .env)');
  if (e.code === 'ENOTFOUND') return new Error(`No se encontró el servidor "${env.DB_HOST}" (revisa DB_HOST y tu conexión a internet)`);
  if (e.code === 'ETIMEDOUT' || /timeout/i.test(e.message)) return new Error('La base de datos no respondió a tiempo (revisa DB_HOST, DB_PORT y tu conexión)');
  return e;
}

/**
 * Conexión a la base de datos (PostgreSQL / Supabase).
 * Los datos salen del .env: DB_HOST, DB_PORT, DB_NAME, DB_USER y DB_PASSWORD.
 */
async function conectar() {
  // Solo las pruebas automáticas pueden correr sin base de datos.
  if (env.DB_MODE === 'memoria') return;
  if (env.DB_MODE !== 'postgres') throw new Error(`DB_MODE="${env.DB_MODE}" no es válido`);
  if (pool) return;
  for (const campo of ['DB_HOST', 'DB_USER', 'DB_PASSWORD']) {
    if (!env[campo]) throw new Error(`Falta ${campo} en el .env${campo === 'DB_PASSWORD' ? ': escribe la contraseña de la base de datos' : ''}`);
  }

  const usarSsl = env.DB_SSL !== undefined ? env.DB_SSL !== 'false' : !esLocal(env.DB_HOST);
  pool = new Pool({
    host: env.DB_HOST,
    port: env.DB_PORT,
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    ssl: usarSsl ? { rejectUnauthorized: false } : false,
    max: env.DB_POOL_MAX,
    // Abrir una conexión a Supabase (TCP + TLS + login) cuesta cientos de ms: se reutilizan las ya abiertas.
    // PERO una conexión que lleva rato sin usarse puede haber sido cerrada en silencio por el pooler de Supabase o por el
    // router; la primera consulta que la use se queda esperando hasta que el sistema operativo se da cuenta (en Windows,
    // unos 20-30 s: era la "pantalla que tarda 30 segundos"). Para que eso no le pase a nadie:
    //  - las conexiones ociosas se descartan a los 30 s (la siguiente petición abre una nueva: ~1 s, no 30),
    //  - un "latido" las usa cada 15 s mientras el backend está encendido (ver iniciarLatido): así siguen vivas y, si alguna
    //    murió, el latido es quien la descubre y se descarta, no la persona,
    //  - query_timeout corta cualquier consulta que no responda en 8 s, y las lecturas se reintentan (ver query).
    min: 0,
    idleTimeoutMillis: 30 * 1000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
    connectionTimeoutMillis: 10000,
    query_timeout: Number(process.env.DB_QUERY_TIMEOUT_MS) || 8000,
  });
  pool.on('error', (e) => console.error('[db] Error en el pool:', e.message));

  try {
    await pool.query('SELECT 1');
    const r = await pool.query('SELECT to_regclass($1) AS tabla', [`${env.DB_SCHEMA}.usuarios`]);
    if (!r.rows[0].tabla) {
      throw new Error(`No existe la tabla "usuarios" en el esquema "${env.DB_SCHEMA}". Ejecuta primero el script db/01_estructura.sql (o revisa DB_SCHEMA).`);
    }
  } catch (e) {
    await pool.end().catch(() => {});
    pool = null;
    throw explicarError(e);
  }
  if (env.NODE_ENV !== 'test') {
    // Calienta el pool: abre varias conexiones en paralelo ahora, no cuando llegue la primera petición del usuario.
    await Promise.all(Array.from({ length: PINGS_POR_LATIDO }, () => pool.query('SELECT 1'))).catch(() => {});
    iniciarLatido();
    console.log(`[db] Conectado a PostgreSQL (esquema ${env.DB_SCHEMA})`);
  }
}

const LATIDO_MS = 15 * 1000;
// Se mantienen tibias TODAS las conexiones del pool (como mucho 6): una pantalla dispara varias consultas a la vez y abrir una nueva cuesta ~1 s.
const PINGS_POR_LATIDO = Math.min(env.DB_POOL_MAX, 6);
let latido = null;

/** Cada 15 s usa unas conexiones del pool con un SELECT 1: así no se quedan dormidas (ver la nota del pool). */
function iniciarLatido() {
  if (latido) return;
  latido = setInterval(() => {
    if (!pool) return;
    Promise.all(Array.from({ length: PINGS_POR_LATIDO }, () => pool.query('SELECT 1'))).catch(() => {});
  }, LATIDO_MS);
  latido.unref(); // no impide que el programa termine
}

async function desconectar() {
  if (latido) {
    clearInterval(latido);
    latido = null;
  }
  if (pool) {
    const p = pool;
    pool = null;
    await p.end();
  }
}

const UMBRAL_CONSULTA_LENTA_MS = Number(process.env.DB_SLOW_QUERY_MS) || 700;
const ES_LECTURA = /^\s*(select|with)\b/i;
const ES_CONEXION_CAIDA = /connection terminated|query read timeout|econnreset|epipe|etimedout/i;
// El pooler de Supabase (modo sesión) solo deja 15 conexiones en total entre todos los que usen la base.
const ES_SATURACION = /EMAXCONNSESSION|max clients reached|too many clients/i;
const ESPERAS_SATURACION_MS = [250, 500, 1000, 2000];
const dormir = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

/**
 * Ejecuta `fn`; si Supabase responde que no hay conexiones libres, espera un momento y lo vuelve a intentar (hasta 4 veces).
 * Es seguro con cualquier consulta: ese error ocurre al pedir la conexión, antes de enviar nada, así que no se repite nada ya hecho.
 */
async function conReintentoDeSaturacion(fn) {
  for (let intento = 0; ; intento += 1) {
    try {
      return await fn();
    } catch (e) {
      if (!ES_SATURACION.test(`${e.code || ''} ${e.message || ''}`) || intento >= ESPERAS_SATURACION_MS.length) throw e;
      console.warn(`[db] Supabase no tiene conexiones libres (límite del pooler). Reintentando en ${ESPERAS_SATURACION_MS[intento]} ms...`);
      await dormir(ESPERAS_SATURACION_MS[intento]);
    }
  }
}

/**
 * Ejecuta una consulta: query('SELECT * FROM t WHERE id = $1', [id]). Si hay transacción en curso, la usa.
 *  - Si una LECTURA falla porque la conexión estaba caída o no respondió, se repite una vez con otra conexión
 *    (el pool ya descartó la mala). Las escrituras nunca se repiten solas: podrían haberse hecho.
 *  - Las consultas que tardan más de 700 ms se avisan en la consola del backend (DB_SLOW_QUERY_MS lo cambia).
 */
async function query(texto, params) {
  if (!pool) throw new Error('La base de datos no está conectada (llama a conectar() primero)');
  const enTransaccion = Boolean(almacen.getStore());
  const inicio = Date.now();
  try {
    try {
      // Dentro de una transacción la conexión ya está tomada (no puede faltar); fuera, se espera si el pooler está lleno.
      return enTransaccion
        ? await almacen.getStore().query(texto, params)
        : await conReintentoDeSaturacion(() => pool.query(texto, params));
    } catch (e) {
      if (!enTransaccion && ES_LECTURA.test(texto) && ES_CONEXION_CAIDA.test(`${e.code || ''} ${e.message || ''}`)) {
        console.warn(`[db] La conexión no respondió (${e.message}). Reintentando la lectura con otra conexión...`);
        return await conReintentoDeSaturacion(() => pool.query(texto, params));
      }
      throw e;
    }
  } catch (e) {
    throw traducirError(e);
  } finally {
    const ms = Date.now() - inicio;
    if (ms >= UMBRAL_CONSULTA_LENTA_MS && env.NODE_ENV !== 'test') {
      console.warn(`[db] Consulta lenta (${ms} ms): ${String(texto).replace(/\s+/g, ' ').trim().slice(0, 90)}`);
    }
  }
}

/**
 * Agrupa varias operaciones en una sola transacción: o se guardan todas o ninguna.
 *   await transaccion(async () => { await A.create(...); await B.create(...); });
 * Si ya hay una transacción abierta, se une a ella. En las pruebas (sin base de datos) solo ejecuta la función, sin reversa.
 */
async function transaccion(fn) {
  if (env.DB_MODE !== 'postgres' || almacen.getStore()) return fn();
  const cliente = await conReintentoDeSaturacion(() => pool.connect());
  try {
    await cliente.query('BEGIN');
    const resultado = await almacen.run(cliente, fn);
    await cliente.query('COMMIT');
    return resultado;
  } catch (e) {
    await cliente.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    cliente.release();
  }
}

/**
 * Bloqueo de aviso dentro de una transacción: quien llegue segundo con la misma clave espera a que la primera termine
 * (se libera solo al hacer COMMIT o ROLLBACK). Sirve para que dos personas no vendan el mismo oro ni abonen el mismo saldo a la vez.
 * Sin transacción o sin PostgreSQL (pruebas en memoria) no hace nada.
 */
async function bloquear(clave) {
  if (env.DB_MODE !== 'postgres' || !almacen.getStore()) return;
  await query('SELECT pg_advisory_xact_lock(hashtext($1))', [String(clave)]);
}

module.exports = { conectar, desconectar, query, transaccion, bloquear };
