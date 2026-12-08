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

const idDe = async (nombre) => (await s.api('GET', '/api/roles', { token: admin })).cuerpo.find((r) => r.nombre === nombre).id_rol;

test('listar roles: trae permisos y cuántos usuarios tiene cada uno', async () => {
  const r = await s.api('GET', '/api/roles', { token: admin });
  assert.equal(r.status, 200);
  const contador = r.cuerpo.find((x) => x.nombre === 'Contador');
  assert.ok(contador.permisos.includes('compras.ver'));
  assert.ok(contador.permisos.includes('compras.descargar'));
  assert.equal(contador.permisos.includes('compras.crear'), false);
  assert.equal(contador.permisos.includes('roles.ver'), false);
  assert.equal(contador.cantidad_usuarios, 1);
  assert.equal(r.cuerpo.find((x) => x.nombre === 'Administrador').sistema, true);
});

test('el catálogo describe módulos, acciones y datos sensibles; el Dashboard solo tiene "ver"', async () => {
  const r = await s.api('GET', '/api/roles/catalogo', { token: admin });
  assert.equal(r.status, 200);
  assert.equal(r.cuerpo.modulos.length, 14);
  assert.deepEqual(r.cuerpo.modulos.find((m) => m.id === 'dashboard').acciones, ['ver']);
  assert.equal(r.cuerpo.modulos.find((m) => m.id === 'compras').acciones.length, 5);
  assert.equal(r.cuerpo.datos_sensibles.length, 3);
});

test('crear un rol con permisos', async () => {
  const r = await s.api('POST', '/api/roles', {
    token: admin,
    cuerpo: { nombre: 'Auditor', descripcion: 'Revisa compras', permisos: ['dashboard.ver', 'compras.ver', 'compras.descargar'] },
  });
  assert.equal(r.status, 201);
  assert.equal(r.cuerpo.estado, 'ACTIVO');
  assert.equal(r.cuerpo.sistema, false);
  assert.deepEqual(r.cuerpo.permisos, ['compras.descargar', 'compras.ver', 'dashboard.ver']);
});

test('crear: nombre repetido 409 (sin importar mayúsculas), permiso inexistente 400, nombre corto 400', async () => {
  assert.equal((await s.api('POST', '/api/roles', { token: admin, cuerpo: { nombre: 'auditor' } })).status, 409);
  const malo = await s.api('POST', '/api/roles', { token: admin, cuerpo: { nombre: 'Raro', permisos: ['dashboard.crear', 'compras.volar'] } });
  assert.equal(malo.status, 400);
  assert.equal(malo.cuerpo.error.detalles.length, 2);
  assert.equal((await s.api('POST', '/api/roles', { token: admin, cuerpo: { nombre: 'ab' } })).status, 400);
  // el rol "Raro" no debió quedar creado a medias
  assert.equal((await s.api('GET', '/api/roles', { token: admin })).cuerpo.some((r) => r.nombre === 'Raro'), false);
});

test('actualizar un rol reemplaza sus permisos', async () => {
  const id = await idDe('Auditor');
  const r = await s.api('PUT', `/api/roles/${id}`, { token: admin, cuerpo: { descripcion: 'Revisa todo', permisos: ['clientes.ver', 'datos.precios'] } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.cuerpo.permisos, ['clientes.ver', 'datos.precios']);
  assert.equal(r.cuerpo.descripcion, 'Revisa todo');
});

test('el rol Administrador no se modifica, no se inactiva y no se elimina', async () => {
  const id = await idDe('Administrador');
  assert.equal((await s.api('PUT', `/api/roles/${id}`, { token: admin, cuerpo: { nombre: 'Jefe' } })).status, 403);
  assert.equal((await s.api('PATCH', `/api/roles/${id}/estado`, { token: admin, cuerpo: {} })).status, 403);
  assert.equal((await s.api('DELETE', `/api/roles/${id}`, { token: admin })).status, 403);
});

test('cambiar estado: alterna sin cuerpo; rechaza estados inválidos', async () => {
  const id = await idDe('Auditor');
  const r1 = await s.api('PATCH', `/api/roles/${id}/estado`, { token: admin });
  assert.deepEqual(r1.cuerpo, { id_rol: id, estado: 'INACTIVO' });
  const r2 = await s.api('PATCH', `/api/roles/${id}/estado`, { token: admin, cuerpo: { estado: 'ACTIVO' } });
  assert.equal(r2.cuerpo.estado, 'ACTIVO');
  assert.equal((await s.api('PATCH', `/api/roles/${id}/estado`, { token: admin, cuerpo: { estado: 'PAUSADO' } })).status, 400);
});

test('un rol inactivo no otorga permisos: ni al iniciar sesión ni con un token ya emitido', async () => {
  const id = await idDe('Auditor');
  await s.api('POST', '/api/usuarios', {
    token: admin,
    cuerpo: { nombre_completo: 'Sara Auditora', correo: 'sara@mmmetalsgold.com', contrasena: 'Sara12345', rol: 'Auditor' },
  });
  const cred = { correo: 'sara@mmmetalsgold.com', contrasena: 'Sara12345' };
  const token = await s.loginComo(cred);
  const me = await s.api('GET', '/api/auth/me', { token });
  assert.deepEqual(me.cuerpo.usuario.permisos, ['clientes.ver', 'datos.precios']);

  await s.api('PATCH', `/api/roles/${id}/estado`, { token: admin, cuerpo: { estado: 'INACTIVO' } });
  assert.equal((await s.api('GET', '/api/auth/me', { token })).status, 403);
  const login = await s.api('POST', '/api/auth/login', { cuerpo: cred });
  assert.equal(login.status, 403);
  assert.match(login.cuerpo.error.mensaje, /rol está inactivo/);

  await s.api('PATCH', `/api/roles/${id}/estado`, { token: admin, cuerpo: { estado: 'ACTIVO' } });
  assert.equal((await s.api('GET', '/api/auth/me', { token })).status, 200);
});

test('los cambios de permisos del rol aplican de inmediato al usuario', async () => {
  const id = await idDe('Auditor');
  const token = await s.loginComo({ correo: 'sara@mmmetalsgold.com', contrasena: 'Sara12345' });
  assert.equal((await s.api('GET', '/api/roles', { token })).status, 403);
  await s.api('PUT', `/api/roles/${id}`, { token: admin, cuerpo: { permisos: ['roles.ver'] } });
  assert.equal((await s.api('GET', '/api/roles', { token })).status, 200);
  // tiene "ver" pero no "crear"
  assert.equal((await s.api('POST', '/api/roles', { token, cuerpo: { nombre: 'Intruso' } })).status, 403);
});

test('eliminar: un rol con usuarios da 409; sin usuarios se elimina', async () => {
  const id = await idDe('Auditor');
  const enUso = await s.api('DELETE', `/api/roles/${id}`, { token: admin });
  assert.equal(enUso.status, 409);
  assert.equal(enUso.cuerpo.error.codigo, 'CONFLICTO');

  const libre = await s.api('POST', '/api/roles', { token: admin, cuerpo: { nombre: 'Temporal', permisos: ['pedidos.ver'] } });
  assert.equal((await s.api('DELETE', `/api/roles/${libre.cuerpo.id_rol}`, { token: admin })).status, 204);
  assert.equal((await s.api('GET', `/api/roles/${libre.cuerpo.id_rol}`, { token: admin })).status, 404);
});
