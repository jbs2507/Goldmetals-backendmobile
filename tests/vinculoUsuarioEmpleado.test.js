const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarServidor } = require('./helpers'); // primero: fija NODE_ENV=test antes de cargar el resto
const mailer = require('../src/utils/mailer');
const VerificacionCodigo = require('../src/models/VerificacionCodigo');
const { ci } = require('../src/models/criterios');

mailer.enviarCorreo = async () => ({ enviado: true });

let s;
let admin;
test.before(async () => {
  s = await iniciarServidor();
  admin = await s.loginAdmin();
});
test.after(() => s.cerrar());

const A = (metodo, ruta, cuerpo) => s.api(metodo, ruta, { token: admin, cuerpo });
const P = (metodo, ruta, cuerpo) => s.api(metodo, ruta, { cuerpo });
const usuarioPorCorreo = async (correo) => (await A('GET', '/api/usuarios')).cuerpo.find((u) => u.correo === correo);
const empleado = async (id) => (await A('GET', `/api/empleados/${id}`)).cuerpo;

let idEmpleado;
let idUsuario;
const CORREO = 'vacaciones.vinculo@mmmetalsgold.com';

test('un empleado con acceso, ya confirmado, para probar el vínculo usuario ↔ empleado', async () => {
  const r = await A('POST', '/api/empleados', {
    nombre_completo: 'Vera Vacaciones', cargo: 'Contador', correo: CORREO, fecha_ingreso: '2026-10-20', con_acceso: true,
  });
  assert.equal(r.status, 201, JSON.stringify(r.cuerpo));
  idEmpleado = r.cuerpo.id_empleado;
  const fila = await VerificacionCodigo.findOne({ correo: ci(CORREO), estado: 'PENDIENTE' });
  const ok = await P('POST', '/api/auth/verificar-correo', { correo: CORREO, codigo: fila.codigo_autorizacion, contrasena: 'Vacaciones2026' });
  assert.equal(ok.status, 200, JSON.stringify(ok.cuerpo));
  idUsuario = (await usuarioPorCorreo(CORREO)).id_usuario;
});

test('inactivar al empleado (vacaciones) inactiva a su usuario pero NO lo desvincula; al activarlo vuelve todo', async () => {
  const a = await A('PATCH', `/api/empleados/${idEmpleado}/estado`, { estado: 'INACTIVO' });
  assert.equal(a.status, 200);
  const e = await empleado(idEmpleado);
  assert.equal(e.estado, 'INACTIVO');
  assert.equal(e.fecha_finalizacion, null); // sigue vinculado: sin fecha de finalización
  assert.equal((await usuarioPorCorreo(CORREO)).estado, 'INACTIVO');

  const b = await A('PATCH', `/api/empleados/${idEmpleado}/estado`, { estado: 'ACTIVO' });
  assert.equal(b.status, 200);
  assert.equal((await empleado(idEmpleado)).estado, 'ACTIVO');
  assert.equal((await usuarioPorCorreo(CORREO)).estado, 'ACTIVO');
});

test('inactivar / activar al usuario desde Usuarios también cambia a su empleado (van ligados), sin fecha de finalización', async () => {
  const a = await A('PUT', `/api/usuarios/${idUsuario}`, { estado: 'INACTIVO' });
  assert.equal(a.status, 200, JSON.stringify(a.cuerpo));
  assert.equal(a.cuerpo.empleado_vinculado, true);
  const e = await empleado(idEmpleado);
  assert.equal(e.estado, 'INACTIVO');
  assert.equal(e.fecha_finalizacion, null);

  const b = await A('PUT', `/api/usuarios/${idUsuario}`, { estado: 'ACTIVO' });
  assert.equal(b.status, 200, JSON.stringify(b.cuerpo));
  assert.equal((await empleado(idEmpleado)).estado, 'ACTIVO');
});

test('un usuario ligado a un empleado no se elimina desde Usuarios: se explica que se hace desde Empleados', async () => {
  const r = await A('DELETE', `/api/usuarios/${idUsuario}`);
  assert.equal(r.status, 409);
  assert.match(JSON.stringify(r.cuerpo), /Empleados/);
  assert.ok(await usuarioPorCorreo(CORREO)); // sigue existiendo
});

test('un empleado DESVINCULADO no se reactiva ni con el interruptor ni desde Usuarios: solo revinculándolo', async () => {
  const fin = await A('PUT', `/api/empleados/${idEmpleado}`, { estado: 'INACTIVO', fecha_finalizacion: '2026-10-25' });
  assert.equal(fin.status, 200, JSON.stringify(fin.cuerpo));
  assert.equal((await A('PATCH', `/api/empleados/${idEmpleado}/estado`, { estado: 'ACTIVO' })).status, 409);
  const desdeUsuarios = await A('PUT', `/api/usuarios/${idUsuario}`, { estado: 'ACTIVO' });
  assert.equal(desdeUsuarios.status, 409);
  assert.equal((await usuarioPorCorreo(CORREO)).estado, 'INACTIVO');

  // Revincular (nueva fecha de ingreso, sin fecha de finalización) los activa a los dos.
  const rev = await A('PUT', `/api/empleados/${idEmpleado}`, { estado: 'ACTIVO', fecha_ingreso: '2026-10-26', fecha_finalizacion: null });
  assert.equal(rev.status, 200, JSON.stringify(rev.cuerpo));
  assert.equal((await empleado(idEmpleado)).estado, 'ACTIVO');
  assert.equal((await usuarioPorCorreo(CORREO)).estado, 'ACTIVO');
});

test('al terminar, eliminar al empleado se lleva a su usuario', async () => {
  assert.equal((await A('DELETE', `/api/empleados/${idEmpleado}`)).status, 204);
  assert.equal(await usuarioPorCorreo(CORREO), undefined);
});
