const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarServidor, ADMIN } = require('./helpers');

let s;
let admin;
test.before(async () => {
  s = await iniciarServidor();
  admin = await s.loginAdmin();
});
test.after(() => s.cerrar());

const nuevo = (extra = {}) => ({
  nombre_completo: 'Laura Gómez',
  correo: 'laura@mmmetalsgold.com',
  telefono: '3005550000',
  contrasena: 'Laura12345',
  rol: 'Contador',
  ...extra,
});

test('sin token no se entra a usuarios', async () => {
  assert.equal((await s.api('GET', '/api/usuarios')).status, 401);
});

test('el listado trae los 3 usuarios de prueba y nunca la contraseña', async () => {
  const r = await s.api('GET', '/api/usuarios', { token: admin });
  assert.equal(r.status, 200);
  assert.equal(r.cuerpo.length, 3);
  for (const u of r.cuerpo) {
    assert.equal('contrasena' in u, false);
    assert.ok(u.rol);
  }
});

test('crear usuario, y no deja repetir el correo (sin importar mayúsculas)', async () => {
  const r = await s.api('POST', '/api/usuarios', { token: admin, cuerpo: nuevo() });
  assert.equal(r.status, 201);
  assert.equal(r.cuerpo.rol, 'Contador');
  assert.equal(r.cuerpo.estado, 'ACTIVO');
  const dup = await s.api('POST', '/api/usuarios', { token: admin, cuerpo: nuevo({ correo: 'LAURA@mmmetalsgold.com' }) });
  assert.equal(dup.status, 409);
  // el nuevo usuario ya puede iniciar sesión con su contraseña
  assert.ok(await s.loginComo({ correo: 'laura@mmmetalsgold.com', contrasena: 'Laura12345' }));
});

test('crear con un rol que no existe da 400', async () => {
  const r = await s.api('POST', '/api/usuarios', { token: admin, cuerpo: nuevo({ correo: 'x@x.com', rol: 'Inventado' }) });
  assert.equal(r.status, 400);
  assert.equal(r.cuerpo.error.detalles[0].campo, 'rol');
});

test('actualizar nombre, teléfono y rol', async () => {
  const lista = (await s.api('GET', '/api/usuarios', { token: admin })).cuerpo;
  const laura = lista.find((u) => u.correo === 'laura@mmmetalsgold.com');
  const r = await s.api('PUT', `/api/usuarios/${laura.id_usuario}`, {
    token: admin, cuerpo: { nombre_completo: 'Laura Gómez R.', rol: 'Abogado' },
  });
  assert.equal(r.status, 200);
  assert.equal(r.cuerpo.rol, 'Abogado');
  assert.equal(r.cuerpo.nombre_completo, 'Laura Gómez R.');
});

test('actualizar con el correo de otro usuario da 409; sin datos da 400; id inexistente 404', async () => {
  const lista = (await s.api('GET', '/api/usuarios', { token: admin })).cuerpo;
  const laura = lista.find((u) => u.correo === 'laura@mmmetalsgold.com');
  assert.equal((await s.api('PUT', `/api/usuarios/${laura.id_usuario}`, { token: admin, cuerpo: { correo: ADMIN.correo } })).status, 409);
  assert.equal((await s.api('PUT', `/api/usuarios/${laura.id_usuario}`, { token: admin, cuerpo: {} })).status, 400);
  assert.equal((await s.api('PUT', '/api/usuarios/9999', { token: admin, cuerpo: { nombre_completo: 'Nadie Aquí' } })).status, 404);
  assert.equal((await s.api('GET', '/api/usuarios/abc', { token: admin })).status, 400);
});

test('usuario INACTIVO no puede iniciar sesión, y su token deja de servir', async () => {
  const lista = (await s.api('GET', '/api/usuarios', { token: admin })).cuerpo;
  const laura = lista.find((u) => u.correo === 'laura@mmmetalsgold.com');
  const tokenLaura = await s.loginComo({ correo: 'laura@mmmetalsgold.com', contrasena: 'Laura12345' });
  assert.equal((await s.api('GET', '/api/auth/me', { token: tokenLaura })).status, 200);

  await s.api('PUT', `/api/usuarios/${laura.id_usuario}`, { token: admin, cuerpo: { estado: 'INACTIVO' } });

  const login = await s.api('POST', '/api/auth/login', { cuerpo: { correo: 'laura@mmmetalsgold.com', contrasena: 'Laura12345' } });
  assert.equal(login.status, 403);
  assert.match(login.cuerpo.error.mensaje, /inactivo/);
  assert.equal((await s.api('GET', '/api/auth/me', { token: tokenLaura })).status, 401);
});

test('la cuenta del administrador principal es de solo consulta: no se elimina, ni se inactiva, ni se edita', async () => {
  const lista = (await s.api('GET', '/api/usuarios', { token: admin })).cuerpo;
  const principal = lista.find((u) => u.correo === ADMIN.correo);
  assert.equal((await s.api('DELETE', `/api/usuarios/${principal.id_usuario}`, { token: admin })).status, 403);
  assert.equal(principal.protegido, true);
  for (const cambio of [{ estado: 'INACTIVO' }, { rol: 'Contador' }, { correo: 'otro@mmmetalsgold.com' }, { nombre_completo: 'Administrador General' }, { telefono: '3001234567' }]) {
    const r = await s.api('PUT', `/api/usuarios/${principal.id_usuario}`, { token: admin, cuerpo: cambio });
    assert.equal(r.status, 403, JSON.stringify(cambio));
  }
  // sigue pudiéndose consultar
  assert.equal((await s.api('GET', `/api/usuarios/${principal.id_usuario}`, { token: admin })).status, 200);
});

test('cualquier usuario con rol Administrador es de solo consulta: no se edita, ni se inactiva, ni se elimina, ni se le cambia la clave', async () => {
  const creado = await s.api('POST', '/api/usuarios', {
    token: admin,
    cuerpo: nuevo({ correo: 'otroadmin@mmmetalsgold.com', rol: 'Administrador', contrasena: 'OtroAdmin123' }),
  });
  assert.equal(creado.status, 201);
  const id = creado.cuerpo.id_usuario;
  assert.equal(creado.cuerpo.protegido, true);
  assert.equal((await s.api('GET', `/api/usuarios/${id}`, { token: admin })).cuerpo.protegido, true);
  for (const cambio of [{ estado: 'INACTIVO' }, { rol: 'Contador' }, { correo: 'x@mmmetalsgold.com' }, { nombre_completo: 'Otro Nombre' }, { telefono: '3001234567' }]) {
    const r = await s.api('PUT', `/api/usuarios/${id}`, { token: admin, cuerpo: cambio });
    assert.equal(r.status, 403, JSON.stringify(cambio));
  }
  assert.equal((await s.api('DELETE', `/api/usuarios/${id}`, { token: admin })).status, 403);
  assert.equal((await s.api('POST', `/api/usuarios/${id}/restablecer-contrasena`, { token: admin, cuerpo: { contrasena: 'NuevaClave123' } })).status, 403);
  // sigue pudiéndose consultar y puede entrar con su clave de siempre
  assert.equal((await s.api('GET', `/api/usuarios/${id}`, { token: admin })).status, 200);
  await s.loginComo({ correo: 'otroadmin@mmmetalsgold.com', contrasena: 'OtroAdmin123' });
});

test('un usuario que no es Administrador sí se puede editar, inactivar y eliminar', async () => {
  const creado = await s.api('POST', '/api/usuarios', {
    token: admin,
    cuerpo: nuevo({ correo: 'normal@mmmetalsgold.com', rol: 'Contador', contrasena: 'Normal12345' }),
  });
  const id = creado.cuerpo.id_usuario;
  assert.equal(creado.cuerpo.protegido, false);
  assert.equal((await s.api('PUT', `/api/usuarios/${id}`, { token: admin, cuerpo: { estado: 'INACTIVO' } })).status, 200);
  assert.equal((await s.api('DELETE', `/api/usuarios/${id}`, { token: admin })).status, 204);
});
