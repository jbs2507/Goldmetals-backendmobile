// Copia de seguridad de los DATOS (todas las tablas del esquema) en un archivo comprimido, sin necesitar pg_dump.
// Solo LEE la base: no cambia nada. El esquema (las tablas) ya está en los archivos de /db, así que con ambos se puede reconstruir todo.
//   npm run respaldo                        -> crea respaldos/goldmetals-AAAA-MM-DD_HHMM.json.gz
//   npm run respaldo -- --verificar ARCHIVO -> comprueba que el archivo se lee completo y compara cuántas filas tiene cada tabla con la base de hoy
// IMPORTANTE: el archivo contiene TODA la información (incluidos los hashes de contraseñas y los documentos). Guárdalo en un lugar privado.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const readline = require('node:readline');
const db = require('../src/config/db');
const env = require('../src/config/env');

const CARPETA = path.resolve(__dirname, '../respaldos');
const ident = (n) => `"${env.DB_SCHEMA}"."${String(n).replace(/"/g, '')}"`;

// Los campos binarios (los PDF de los documentos) viajan en base64; las fechas, en ISO.
const reemplazo = (k, v) => (v && v.type === 'Buffer' && Array.isArray(v.data) ? { __bytea: Buffer.from(v.data).toString('base64') } : v);

async function tablas() {
  const r = await db.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = $1 AND table_type = 'BASE TABLE' ORDER BY table_name`,
    [env.DB_SCHEMA]
  );
  return r.rows.map((x) => x.table_name);
}

async function crear() {
  fs.mkdirSync(CARPETA, { recursive: true });
  const d = new Date();
  const dos = (n) => String(n).padStart(2, '0');
  const archivo = path.join(CARPETA, `goldmetals-${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}_${dos(d.getHours())}${dos(d.getMinutes())}.json.gz`);
  const gz = zlib.createGzip();
  const salida = fs.createWriteStream(archivo, { mode: 0o600 }); // solo tu usuario puede leerlo
  gz.pipe(salida);
  const escribir = (linea) => new Promise((ok, mal) => gz.write(`${linea}\n`, (e) => (e ? mal(e) : ok())));

  await escribir(JSON.stringify({ meta: { fecha: d.toISOString(), esquema: env.DB_SCHEMA, version: 1 } }));
  let total = 0;
  for (const tabla of await tablas()) {
    const { rows } = await db.query(`SELECT * FROM ${ident(tabla)}`);
    await escribir(JSON.stringify({ tabla, filas: rows }, reemplazo));
    total += rows.length;
    console.log(`  ${tabla.padEnd(32)} ${String(rows.length).padStart(7)} filas`);
  }
  await new Promise((ok) => { gz.end(); salida.on('close', ok); });
  console.log(`\n✔ Respaldo listo: ${archivo}\n  ${total} filas, ${(fs.statSync(archivo).size / 1024).toFixed(0)} KB. Guárdalo FUERA de este computador (nube privada o disco externo).`);
}

async function verificar(archivo) {
  if (!archivo || !fs.existsSync(archivo)) throw new Error('Indica el archivo: npm run respaldo -- --verificar respaldos/goldmetals-....json.gz');
  const lineas = readline.createInterface({ input: fs.createReadStream(archivo).pipe(zlib.createGunzip()), crlfDelay: Infinity });
  const enArchivo = new Map();
  let meta = null;
  for await (const l of lineas) {
    if (!l.trim()) continue;
    const o = JSON.parse(l); // si el archivo está dañado o incompleto, aquí falla
    if (o.meta) meta = o.meta;
    else enArchivo.set(o.tabla, o.filas.length);
  }
  if (!meta) throw new Error('El archivo no parece un respaldo de GoldMetals (falta su encabezado)');
  console.log(`Archivo legible. Hecho el ${meta.fecha} (esquema ${meta.esquema}), ${enArchivo.size} tablas.\n`);

  let diferencias = 0;
  for (const tabla of await tablas()) {
    const hoy = Number((await db.query(`SELECT count(*) AS n FROM ${ident(tabla)}`)).rows[0].n);
    const antes = enArchivo.get(tabla);
    const estado = antes === undefined ? 'NO ESTÁ en el respaldo' : antes === hoy ? 'igual' : `${hoy - antes > 0 ? '+' : ''}${hoy - antes} desde el respaldo`;
    if (antes === undefined || antes !== hoy) diferencias += 1;
    console.log(`  ${tabla.padEnd(32)} respaldo ${String(antes ?? '-').padStart(7)} | hoy ${String(hoy).padStart(7)}  ${estado}`);
  }
  console.log(diferencias ? `\n${diferencias} tabla(s) con diferencias (es normal si la base cambió después del respaldo).` : '\n✔ Todas las tablas coinciden con la base de hoy.');
}

async function main() {
  const i = process.argv.indexOf('--verificar');
  await db.conectar();
  if (i >= 0) await verificar(process.argv[i + 1]);
  else await crear();
}

main()
  .catch((e) => { console.error(`✖ ${e.message}`); process.exitCode = 1; })
  .finally(() => db.desconectar());
