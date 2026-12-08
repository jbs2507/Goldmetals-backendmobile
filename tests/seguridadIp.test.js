process.env.LIMITE_API_POR_MIN = '20'; // antes de cargar la app: así el tope general se prueba con pocas peticiones
const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarServidor } = require('./helpers'); // fija NODE_ENV=test
const env = require('../src/config/env');
const mailer = require('../src/utils/mailer');
const limitador = require('../src/utils/limitador');

mailer.enviarCorreo = async () => ({ enviado: true });

let s;
test.before(async () => { s = await iniciarServidor(); });
test.after(() => { limitador.configurar({ activo: false }); return s.cerrar(); });
test.beforeEach(() => {
  limitador.reiniciar();
  limitador.configurar({ activo: false });
  env.IPS_BLOQUEADAS = [];
  env.IPS_PERMITIDAS = [];
});

const salud = () => s.api('GET', '/api/health');
const olvide = (correo) => s.api('POST', '/api/auth/olvide-contrasena', { cuerpo: { correo } });

test('lista negra: una IP bloqueada recibe 403 y al quitarla vuelve a entrar', async () => {
  assert.equal((await salud()).status, 200);
  env.IPS_BLOQUEADAS = ['127.0.0.1'];
  const r = await salud();
  assert.equal(r.status, 403);
  assert.match(r.cuerpo.error.mensaje, /no tiene acceso/);
  env.IPS_BLOQUEADAS = [];
  assert.equal((await salud()).status, 200);
});

test('lista negra: acepta rangos IPv4 (CIDR) y no se confunde con otros rangos', async () => {
  env.IPS_BLOQUEADAS = ['10.0.0.0/8', 'basura/99'];
  assert.equal((await salud()).status, 200);
  env.IPS_BLOQUEADAS = ['127.0.0.0/8'];
  assert.equal((await salud()).status, 403);
});

test('tope general: al pasarse de peticiones por minuto responde 429 con Retry-After', async () => {
  limitador.configurar({ activo: true });
  for (let i = 0; i < 20; i += 1) assert.equal((await s.api('GET', '/api/auth/me')).status, 401);
  const r = await s.api('GET', '/api/auth/me');
  assert.equal(r.status, 429);
  assert.equal(r.cuerpo.error.codigo, 'DEMASIADOS_INTENTOS');
});

test('tope general: el chequeo de salud no cuenta', async () => {
  limitador.configurar({ activo: true });
  for (let i = 0; i < 40; i += 1) assert.equal((await salud()).status, 200);
});

test('bloqueo automático: chocar varias veces con el tope bloquea la IP un buen rato', async () => {
  limitador.configurar({ activo: true });
  for (let i = 0; i < 20; i += 1) await s.api('GET', '/api/auth/me');
  for (let i = 0; i < 10; i += 1) assert.equal((await s.api('GET', '/api/auth/me')).status, 429); // 10 choques
  const r = await salud(); // ya bloqueada, incluso en la ruta de salud
  assert.equal(r.status, 429);
  assert.match(r.cuerpo.error.mensaje, /bloqueada temporalmente/);
});

test('bloqueo automático: probar rutas que no existen (escáner) bloquea la IP', async () => {
  limitador.configurar({ activo: true });
  for (let i = 0; i < 10; i += 1) assert.equal((await s.api('GET', `/api/wp-admin-${i}`)).status, 404);
  const r = await s.api('GET', '/api/auth/me');
  assert.equal(r.status, 429);
  assert.match(r.cuerpo.error.mensaje, /bloqueada temporalmente/);
});

test('bloqueo automático: un 404 de un registro que no existe NO cuenta como escaneo', async () => {
  const token = await s.loginAdmin(); // (con el límite apagado)
  limitador.configurar({ activo: true });
  for (let i = 0; i < 12; i += 1) assert.equal((await s.api('GET', '/api/clientes/999999', { token })).status, 404);
  assert.equal((await s.api('GET', '/api/auth/me', { token })).status, 200);
});

test('IPs permitidas: se saltan el tope y el bloqueo automático', async () => {
  limitador.configurar({ activo: true });
  env.IPS_PERMITIDAS = ['127.0.0.1'];
  for (let i = 0; i < 30; i += 1) assert.equal((await s.api('GET', '/api/auth/me')).status, 401);
  for (let i = 0; i < 12; i += 1) assert.equal((await s.api('GET', `/api/nada-${i}`)).status, 404);
  assert.equal((await salud()).status, 200);
});

test('anti-spam: máximo 10 correos por hora para una misma cuenta aunque lleguen desde IPs distintas', async () => {
  limitador.configurar({ activo: true });
  const app = require('../src/app');
  app.set('trust proxy', true); // para simular visitantes distintos con X-Forwarded-For
  try {
    const desde = async (ip, correo) => {
      const r = await fetch(`${s.base}/api/auth/olvide-contrasena`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
        body: JSON.stringify({ correo }),
      });
      return { status: r.status, cuerpo: await r.json() };
    };
    for (let i = 1; i <= 10; i += 1) assert.equal((await desde(`198.51.100.${i}`, 'victima@ejemplo.com')).status, 200);
    const r = await desde('198.51.100.99', 'VICTIMA@ejemplo.com'); // otra IP, mismo correo (en mayúsculas)
    assert.equal(r.status, 429);
    assert.match(r.cuerpo.error.mensaje, /varios correos/);
    assert.equal((await desde('198.51.100.99', 'otra@ejemplo.com')).status, 200); // otra cuenta sigue normal
  } finally {
    app.set('trust proxy', false);
  }
});
