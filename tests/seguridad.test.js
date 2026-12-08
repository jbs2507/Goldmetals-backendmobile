const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarServidor } = require('./helpers'); // primero: fija NODE_ENV=test
const mailer = require('../src/utils/mailer');
const limitador = require('../src/utils/limitador');
const { Errores, validarContrasena } = require('../src/validators/campos');

const enviados = [];
const enviarOriginal = mailer.enviarCorreo; // para probar que en pruebas nunca sale correo real
mailer.enviarCorreo = async (m) => { enviados.push(m); return { enviado: true }; };

let s;
let admin;
test.before(async () => {
  s = await iniciarServidor();
  admin = await s.loginAdmin();
});
test.after(() => { limitador.configurar({ activo: false }); return s.cerrar(); });
test.beforeEach(() => { limitador.reiniciar(); limitador.configurar({ activo: false }); });

const login = (correo, contrasena) => s.api('POST', '/api/auth/login', { cuerpo: { correo, contrasena } });
const CONTADOR = 'contador@mmmetalsgold.com';
const tokenDe = (m) => m.texto.match(/token=([a-f0-9]{64})/)[1];

// ---------- Contraseña ----------
test('la contraseña exige 8 caracteres, una letra y un número (igual que la web)', () => {
  const falla = (v) => { const e = new Errores(); validarContrasena(e, v); return e.lista.length > 0; };
  assert.ok(falla('abcdefgh'));
  assert.ok(falla('12345678'));
  assert.ok(falla('abc123'));
  assert.ok(!falla('abcd1234'));
  assert.ok(!falla('Ñandú2026'));
});

// ---------- Límite de intentos en el login ----------
test('login: 5 fallos seguidos bloquean a esa persona aunque después acierte; otra persona no se ve afectada', async () => {
  limitador.configurar({ activo: true });
  for (let i = 0; i < 5; i += 1) assert.equal((await login(CONTADOR, 'incorrecta1')).status, 401);

  const bloqueado = await login(CONTADOR, 'Contador12345'); // la correcta, pero ya está bloqueada
  assert.equal(bloqueado.status, 429);
  assert.equal(bloqueado.cuerpo.error.codigo, 'DEMASIADOS_INTENTOS');
  assert.match(bloqueado.cuerpo.error.mensaje, /Demasiados intentos fallidos/);

  assert.equal((await login('abogado@mmmetalsgold.com', 'Abogado12345')).status, 200); // otra persona entra normal

  limitador.reiniciar(); // (el bloqueo dura 15 minutos; aquí se simula que pasaron)
  assert.equal((await login(CONTADOR, 'Contador12345')).status, 200);
});

test('login: un correo que no existe se bloquea igual (no delata cuáles existen)', async () => {
  limitador.configurar({ activo: true });
  for (let i = 0; i < 5; i += 1) assert.equal((await login('nadie@nada.com', 'incorrecta1')).status, 401);
  assert.equal((await login('nadie@nada.com', 'incorrecta1')).status, 429);
});

test('login: un acierto borra el conteo de fallos', async () => {
  limitador.configurar({ activo: true });
  for (let i = 0; i < 3; i += 1) await login(CONTADOR, 'incorrecta1');
  assert.equal((await login(CONTADOR, 'Contador12345')).status, 200);
  for (let i = 0; i < 4; i += 1) assert.equal((await login(CONTADOR, 'incorrecta1')).status, 401); // sigue sin bloquearse
});

test('login: 30 fallos desde la misma dirección bloquean cualquier intento desde ella', async () => {
  limitador.configurar({ activo: true });
  for (let i = 0; i < 30; i += 1) assert.equal((await login(`persona${i}@nada.com`, 'incorrecta1')).status, 401);
  assert.equal((await login('admin@mmmetalsgold.com', 'Admin12345')).status, 429);
});

test('el bloqueo se levanta solo cuando pasa el tiempo', async () => {
  limitador.configurar({ activo: true });
  const b = limitador.crearBloqueador({ max: 2, ventanaMs: 1000, bloqueoMs: 60 });
  b.fallo('x'); b.fallo('x');
  assert.ok(b.bloqueadoMs('x') > 0);
  await new Promise((r) => setTimeout(r, 90));
  assert.equal(b.bloqueadoMs('x'), 0);
});

test('recuperar la contraseña por correo levanta el bloqueo del login', async () => {
  limitador.configurar({ activo: true });
  for (let i = 0; i < 5; i += 1) await login(CONTADOR, 'incorrecta1');
  assert.equal((await login(CONTADOR, 'Contador12345')).status, 429);

  await s.api('POST', '/api/auth/olvide-contrasena', { cuerpo: { correo: CONTADOR } });
  const olvide = enviados.filter((m) => m.para === CONTADOR && /token=/.test(m.texto)).at(-1);
  assert.equal((await s.api('POST', '/api/auth/restablecer-contrasena', { cuerpo: { token: tokenDe(olvide), contrasena: 'Recuperada2026' } })).status, 200);
  assert.equal((await login(CONTADOR, 'Recuperada2026')).status, 200);
});

// ---------- Límite de peticiones en la recuperación ----------
test('olvidé mi contraseña: máximo 10 peticiones cada 15 minutos por dirección', async () => {
  limitador.configurar({ activo: true });
  const pedir = () => s.api('POST', '/api/auth/olvide-contrasena', { cuerpo: { correo: 'nadie@nada.com' } });
  for (let i = 0; i < 10; i += 1) assert.equal((await pedir()).status, 200);
  const r = await pedir();
  assert.equal(r.status, 429);
  assert.equal(r.cuerpo.error.codigo, 'DEMASIADOS_INTENTOS');
});

test('verificar el enlace: máximo 30 peticiones cada 15 minutos por dirección', async () => {
  limitador.configurar({ activo: true });
  const pedir = () => s.api('POST', '/api/auth/verificar-enlace', { cuerpo: { token: 'a'.repeat(64) } });
  for (let i = 0; i < 30; i += 1) assert.equal((await pedir()).status, 400);
  assert.equal((await pedir()).status, 429);
});

// ---------- Aviso de contraseña cambiada ----------
const avisos = () => enviados.filter((m) => /Tu contraseña fue cambiada/.test(m.asunto));

test('al recuperar la contraseña llega un aviso con diseño a ese usuario', async () => {
  const antes = avisos().length;
  await s.api('POST', '/api/auth/olvide-contrasena', { cuerpo: { correo: 'abogado@mmmetalsgold.com' } });
  const olvide = enviados.filter((m) => m.para === 'abogado@mmmetalsgold.com' && /token=/.test(m.texto)).at(-1);
  await s.api('POST', '/api/auth/restablecer-contrasena', { cuerpo: { token: tokenDe(olvide), contrasena: 'Recuperada2026' } });

  assert.equal(avisos().length, antes + 1);
  const a = avisos().at(-1);
  assert.equal(a.para, 'abogado@mmmetalsgold.com');
  assert.match(a.html, /Hola, <strong>Abogado<\/strong>/);
  assert.match(a.html, /con el enlace de recuperación/);
  assert.match(a.html, /Proteger mi cuenta/);
  assert.match(a.html, /olvide-clave/);
  assert.match(a.html, /Un sistema, toda tu operación/);
  assert.equal(a.adjuntos[0].cid, 'logo-goldmetals');
  assert.match(a.texto, /Si no fuiste tú/);
});

test('el aviso también sale cuando alguien cambia su contraseña desde el perfil y cuando se la restablece un administrador', async () => {
  // (el contador quedó con 'Recuperada2026' tras la prueba de recuperación de arriba)
  const token = (await login(CONTADOR, 'Recuperada2026')).cuerpo.token;

  const antes = avisos().length;
  const r = await s.api('POST', '/api/auth/cambiar-contrasena', { token, cuerpo: { contrasena_actual: 'Recuperada2026', contrasena_nueva: 'DesdePerfil2026' } });
  assert.equal(r.status, 200);
  assert.equal(avisos().length, antes + 1);
  assert.match(avisos().at(-1).html, /desde tu perfil/);

  const usuarios = (await s.api('GET', '/api/usuarios', { token: admin })).cuerpo;
  const contador = usuarios.find((u) => u.correo === CONTADOR);
  const ra = await s.api('POST', `/api/usuarios/${contador.id_usuario}/restablecer-contrasena`, { token: admin, cuerpo: { contrasena: 'PorAdmin2026' } });
  assert.equal(ra.status, 200);
  assert.equal(avisos().length, antes + 2);
  assert.match(avisos().at(-1).html, /Un administrador de Gold Metals App/);
  assert.equal(avisos().at(-1).para, CONTADOR);
});

test('nunca se envía correo de verdad durante las pruebas (aunque el .env tenga SMTP)', async () => {
  const antesHost = process.env.SMTP_HOST;
  process.env.SMTP_HOST = 'smtp.invalido.test';
  try {
    // Se usa el envío original (no el interceptado): debe responder sin intentar conectarse a ningún servidor.
    assert.deepEqual(await enviarOriginal({ para: 'x@y.com', asunto: 'a', texto: 'b' }), { enviado: false });
  } finally {
    if (antesHost === undefined) delete process.env.SMTP_HOST; else process.env.SMTP_HOST = antesHost;
  }
});
