const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarServidor } = require('./helpers');

let s;
let admin;
test.before(async () => {
  s = await iniciarServidor();
  admin = await s.loginAdmin();
});
test.after(() => s.cerrar());

test('el usuario cambia su nombre y teléfono; el correo y el rol no cambian', async () => {
  const r = await s.api('PUT', '/api/auth/perfil', { token: admin, cuerpo: { nombre_completo: 'Ana María Gómez', telefono: '3001234567', correo: 'otro@x.com', id_rol: 99 } });
  assert.equal(r.status, 200);
  assert.equal(r.cuerpo.usuario.nombre_completo, 'Ana María Gómez');
  assert.equal(r.cuerpo.usuario.telefono, '3001234567');
  assert.equal(r.cuerpo.usuario.correo, 'admin@mmmetalsgold.com');
  assert.equal(r.cuerpo.usuario.rol, 'Administrador');
  assert.ok(r.cuerpo.usuario.permisos.length > 0);
  const me = await s.api('GET', '/api/auth/me', { token: admin });
  assert.equal(me.cuerpo.usuario.nombre_completo, 'Ana María Gómez');
});

test('el perfil valida los datos y quita el teléfono si va vacío', async () => {
  assert.equal((await s.api('PUT', '/api/auth/perfil', { token: admin, cuerpo: { nombre_completo: 'A', telefono: '' } })).status, 400);
  assert.equal((await s.api('PUT', '/api/auth/perfil', { token: admin, cuerpo: { nombre_completo: 'Ana Gómez', telefono: '123' } })).status, 400);
  const ok = await s.api('PUT', '/api/auth/perfil', { token: admin, cuerpo: { nombre_completo: 'Ana Gómez', telefono: '' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.cuerpo.usuario.telefono, null);
  assert.equal((await s.api('PUT', '/api/auth/perfil', { cuerpo: { nombre_completo: 'Ana Gómez' } })).status, 401);
});

test('cambiar la contraseña pide la actual y la nueva debe ser distinta', async () => {
  const base = '/api/auth/cambiar-contrasena';
  const mala = await s.api('POST', base, { token: admin, cuerpo: { contrasena_actual: 'Incorrecta1', contrasena_nueva: 'NuevaClave2026' } });
  assert.equal(mala.status, 400); // 400 y no 401: la web no debe cerrar la sesión
  assert.ok(mala.cuerpo.error.detalles.some((d) => d.campo === 'contrasena_actual'));
  assert.equal((await s.api('POST', base, { token: admin, cuerpo: { contrasena_actual: 'Admin12345', contrasena_nueva: 'Admin12345' } })).status, 400);
  assert.equal((await s.api('POST', base, { token: admin, cuerpo: { contrasena_actual: 'Admin12345', contrasena_nueva: 'corta' } })).status, 400);
  assert.equal((await s.api('POST', base, { cuerpo: {} })).status, 401);

  const ok = await s.api('POST', base, { token: admin, cuerpo: { contrasena_actual: 'Admin12345', contrasena_nueva: 'NuevaClave2026' } });
  assert.equal(ok.status, 200);
  assert.equal((await s.api('POST', '/api/auth/login', { cuerpo: { correo: 'admin@mmmetalsgold.com', contrasena: 'Admin12345' } })).status, 401);
  assert.equal((await s.api('POST', '/api/auth/login', { cuerpo: { correo: 'admin@mmmetalsgold.com', contrasena: 'NuevaClave2026' } })).status, 200);
});
