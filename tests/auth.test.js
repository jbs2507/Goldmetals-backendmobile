const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarServidor, ADMIN } = require('./helpers');

let s;
test.before(async () => { s = await iniciarServidor(); });
test.after(() => s.cerrar());

test('login correcto: devuelve token, rol y permisos', async () => {
  const r = await s.api('POST', '/api/auth/login', { cuerpo: ADMIN });
  assert.equal(r.status, 200);
  assert.ok(r.cuerpo.token);
  assert.equal(r.cuerpo.usuario.rol, 'Administrador');
  assert.ok(r.cuerpo.usuario.permisos.includes('roles.crear'));
  assert.ok(r.cuerpo.usuario.permisos.includes('datos.precios'));
  assert.equal('contrasena' in r.cuerpo.usuario, false);
});

test('login: contraseña incorrecta y correo inexistente dan el MISMO mensaje (no revela qué correos existen)', async () => {
  const mala = await s.api('POST', '/api/auth/login', { cuerpo: { correo: ADMIN.correo, contrasena: 'Equivocada1' } });
  const noExiste = await s.api('POST', '/api/auth/login', { cuerpo: { correo: 'nadie@x.com', contrasena: 'Equivocada1' } });
  assert.equal(mala.status, 401);
  assert.equal(noExiste.status, 401);
  assert.equal(mala.cuerpo.error.mensaje, noExiste.cuerpo.error.mensaje);
});

test('login: el correo no distingue mayúsculas', async () => {
  const r = await s.api('POST', '/api/auth/login', { cuerpo: { correo: '  ADMIN@MMMetalsGold.com ', contrasena: ADMIN.contrasena } });
  assert.equal(r.status, 200);
});

test('login sin datos responde 400 con el detalle de cada campo', async () => {
  const r = await s.api('POST', '/api/auth/login', { cuerpo: {} });
  assert.equal(r.status, 400);
  assert.equal(r.cuerpo.error.codigo, 'VALIDACION');
  const campos = r.cuerpo.error.detalles.map((d) => d.campo).sort();
  assert.deepEqual(campos, ['contrasena', 'correo']);
});

test('GET /api/auth/me: sin token 401, token falso 401, token bueno 200', async () => {
  assert.equal((await s.api('GET', '/api/auth/me')).status, 401);
  assert.equal((await s.api('GET', '/api/auth/me', { token: 'esto.no.sirve' })).status, 401);
  const token = await s.loginAdmin();
  const r = await s.api('GET', '/api/auth/me', { token });
  assert.equal(r.status, 200);
  assert.equal(r.cuerpo.usuario.correo, ADMIN.correo);
});

test('un token con la firma alterada se rechaza', async () => {
  const token = await s.loginAdmin();
  const [h, p, firma] = token.split('.');
  const falsa = `${h}.${p}.${firma.slice(0, -2)}${firma.endsWith('A') ? 'B' : 'A'}x`;
  assert.equal((await s.api('GET', '/api/auth/me', { token: falsa })).status, 401);
});

test('el registro público ya no existe: POST /api/auth/registro responde 404', async () => {
  const r = await s.api('POST', '/api/auth/registro', {
    cuerpo: { nombre_completo: 'Ana Pérez', correo: 'ana@correo.com', contrasena: 'Clave12345' },
  });
  assert.equal(r.status, 404);
});
