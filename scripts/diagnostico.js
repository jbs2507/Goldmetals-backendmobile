// Mide dónde se va el tiempo cuando la web tarda en traer información. NO modifica nada: solo lee.
//
//   npm run diagnostico
//
// Te dice cuánto tarda: abrir una conexión nueva a Supabase, una consulta simple (la "distancia" real hasta la base),
// y lo que hacen las pantallas (usuarios, roles, permisos). Con eso se sabe si el problema es la distancia,
// la red de tu computador o el código.
const { Client } = require('pg');
const env = require('../src/config/env');
const db = require('../src/config/db');

const redondear = (n) => Math.round(n);
const mediana = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const ahora = () => Number(process.hrtime.bigint()) / 1e6;
const linea = (nombre, ms, nota = '') => console.log(`  ${nombre.padEnd(44)} ${String(redondear(ms)).padStart(6)} ms  ${nota}`);

async function medir(fn) {
  const t = ahora();
  await fn();
  return ahora() - t;
}

async function conexionNueva() {
  const local = ['localhost', '127.0.0.1', '::1'].includes(env.DB_HOST);
  const usarSsl = env.DB_SSL !== undefined ? env.DB_SSL !== 'false' : !local;
  const cliente = new Client({
    host: env.DB_HOST, port: env.DB_PORT, database: env.DB_NAME, user: env.DB_USER, password: env.DB_PASSWORD,
    ssl: usarSsl ? { rejectUnauthorized: false } : false, connectionTimeoutMillis: 20000,
  });
  const t = ahora();
  await cliente.connect();
  const conectar = ahora() - t;
  const t2 = ahora();
  await cliente.query('SELECT 1');
  const primera = ahora() - t2;
  await cliente.end();
  return { conectar, primera };
}

async function main() {
  console.log(`\nDiagnóstico GoldMetals — base: ${env.DB_HOST}:${env.DB_PORT}\n`);
  const problemas = [];

  console.log('1) Conexión');
  let nueva;
  try {
    nueva = await conexionNueva();
  } catch (e) {
    console.log(`  No se pudo conectar: ${e.message}\n  Revisa DB_HOST, DB_USER, DB_PASSWORD y tu internet.\n`);
    process.exit(1);
  }
  linea('Abrir una conexión nueva (TCP + TLS + login)', nueva.conectar, nueva.conectar > 3000 ? '<- MUY LENTO' : '');
  linea('Primera consulta en esa conexión', nueva.primera);

  console.log('\n2) Consulta simple (SELECT 1) con el pool del backend');
  await db.conectar();
  const rtt = [];
  for (let i = 0; i < 6; i += 1) rtt.push(await medir(() => db.query('SELECT 1')));
  linea('Mediana de 6 consultas seguidas', mediana(rtt), '<- esta es la "distancia" hasta la base');
  linea('La más lenta', Math.max(...rtt));
  linea('4 consultas a la vez', await medir(() => Promise.all([1, 2, 3, 4].map(() => db.query('SELECT 1')))));

  console.log('\n3) Lo que hace la web');
  const Usuario = require('../src/models/Usuario');
  const permisoService = require('../src/services/permisoService');
  const usuarioService = require('../src/services/usuarioService');
  const rolService = require('../src/services/rolService');
  const { correoAdminPrincipal } = require('../src/config/auth');
  const { ci } = require('../src/models/criterios');
  const admin = await Usuario.findOne({ correo: ci(correoAdminPrincipal) });

  const tCtx = admin ? await medir(() => permisoService.contextoDeUsuario(admin.id_usuario)) : 0;
  if (admin) linea('Validar la sesión (usuario + rol + permisos)', tCtx, 'se hace en cada petición');
  const tUsu = await medir(() => usuarioService.listar());
  linea('Pantalla Usuarios (listar)', tUsu);
  const tRol = await medir(() => rolService.listar());
  linea('Pantalla Roles (listar)', tRol);
  const tUsu2 = await medir(() => usuarioService.listar());
  linea('Pantalla Usuarios otra vez (conexión ya abierta)', tUsu2);

  await db.desconectar();

  const m = mediana(rtt);
  console.log('\nResultado');
  if (nueva.conectar > 3000) problemas.push(`Abrir una conexión tarda ${redondear(nueva.conectar / 1000)} s: suele ser el antivirus, una VPN, el firewall o un internet inestable.`);
  if (m > 300) problemas.push(`Cada consulta tarda ${redondear(m)} ms. Una pantalla hace varias seguidas, por eso se siente lenta. Revisa en Supabase (Project Settings > Infrastructure) en qué región está el proyecto; si queda lejos de Colombia, la distancia es lo que pesa.`);
  if (tUsu2 > 2000) problemas.push('Listar usuarios sigue tardando más de 2 s con la conexión ya abierta: copia esta salida completa y se revisa la consulta.');
  if (!problemas.length) {
    console.log('  Todo está dentro de lo normal. Si la web igual tarda, el cuello de botella no es la base de datos:');
    console.log('  mira la consola del backend (npm run dev): cada petición muestra cuánto tardó, y las consultas lentas salen como "[db] Consulta lenta".');
  } else {
    problemas.forEach((p) => console.log(`  - ${p}`));
  }
  console.log('');
}

main().then(() => process.exit(0)).catch((e) => { console.error('Falló el diagnóstico:', e.message); process.exit(1); });
