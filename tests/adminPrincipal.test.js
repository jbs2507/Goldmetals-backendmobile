const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarServidor } = require('./helpers'); // primero: fija NODE_ENV=test
const { configurarAdminPrincipal } = require('../src/services/adminPrincipalService');
const { correoAdminPrincipal } = require('../src/config/auth');

let s;
test.before(async () => { s = await iniciarServidor(); });
test.after(() => s.cerrar());

const login = (correo, contrasena) => s.api('POST', '/api/auth/login', { cuerpo: { correo, contrasena } });
const ANTERIOR = 'admin@mmmetalsgold.com';

test('en las pruebas el administrador principal siempre es el de ejemplo (aunque el .env tenga otro)', () => {
  assert.equal(correoAdminPrincipal, ANTERIOR);
});

test('cambiar el correo y la contraseña del administrador: es la misma cuenta, la vieja deja de servir y se cierran sus sesiones', async () => {
  const sesionVieja = await s.loginAdmin();
  assert.equal((await s.api('GET', '/api/auth/me', { token: sesionVieja })).status, 200);

  const r = await configurarAdminPrincipal({
    correo: 'direccion@goldmetals.com', nombre: 'Juliana Admin', contrasena: 'ClaveNueva2026', correoAnterior: ANTERIOR,
  });
  assert.equal(r.accion, 'renombrado');
  assert.equal(r.usuario.id_usuario, 1); // la misma cuenta: conserva su identificador

  assert.equal((await login(ANTERIOR, 'Admin12345')).status, 401);              // ni el correo ni la clave viejos
  assert.equal((await login('direccion@goldmetals.com', 'Admin12345')).status, 401);
  const ok = await login('direccion@goldmetals.com', 'ClaveNueva2026');
  assert.equal(ok.status, 200);
  assert.equal(ok.cuerpo.usuario.nombre_completo, 'Juliana Admin');
  assert.equal(ok.cuerpo.usuario.correo, 'direccion@goldmetals.com');
  assert.equal((await s.api('GET', '/api/auth/me', { token: sesionVieja })).status, 401); // sesión anterior cerrada
  assert.equal((await s.api('GET', '/api/usuarios', { token: ok.cuerpo.token })).status, 200); // sigue siendo administrador
});

test('si el administrador con ese correo ya existe, solo se le cambia la contraseña', async () => {
  const r = await configurarAdminPrincipal({ correo: 'direccion@goldmetals.com', nombre: '', contrasena: 'OtraClave2026', correoAnterior: ANTERIOR });
  assert.equal(r.accion, 'actualizado');
  assert.equal((await login('direccion@goldmetals.com', 'ClaveNueva2026')).status, 401);
  const ok = await login('direccion@goldmetals.com', 'OtraClave2026');
  assert.equal(ok.status, 200);
  assert.equal(ok.cuerpo.usuario.nombre_completo, 'Juliana Admin'); // sin nombre nuevo, conserva el que tenía
});

test('no convierte en administrador a alguien que ya existe con otro rol', async () => {
  await assert.rejects(
    configurarAdminPrincipal({ correo: 'contador@mmmetalsgold.com', nombre: '', contrasena: 'ClaveNueva2026', correoAnterior: ANTERIOR }),
    /ya lo usa otro usuario que no es Administrador/
  );
  assert.equal((await login('contador@mmmetalsgold.com', 'Contador12345')).status, 200); // el contador quedó intacto
});

test('si no existe ningún administrador, lo crea con rol Administrador', async () => {
  const r = await configurarAdminPrincipal({ correo: 'nuevo@goldmetals.com', nombre: 'Gerencia', contrasena: 'Gerencia2026', correoAnterior: 'noexiste@goldmetals.com' });
  assert.equal(r.accion, 'creado');
  const ok = await login('nuevo@goldmetals.com', 'Gerencia2026');
  assert.equal(ok.status, 200);
  assert.equal((await s.api('GET', '/api/usuarios', { token: ok.cuerpo.token })).status, 200);
});
