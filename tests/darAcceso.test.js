const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarServidor } = require('./helpers'); // primero: fija NODE_ENV=test antes de cargar el resto
const mailer = require('../src/utils/mailer');
const VerificacionCodigo = require('../src/models/VerificacionCodigo');
const Empleado = require('../src/models/Empleado');
const { ci } = require('../src/models/criterios');

// Se intercepta el envío de correos para leer el código que recibiría el empleado.
const enviados = [];
let correoCaido = false;
mailer.enviarCorreo = async (m) => {
  if (correoCaido) throw new Error('SMTP caído');
  enviados.push(m);
  return { enviado: true };
};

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
const codigoDe = async (correo) => (await VerificacionCodigo.findOne({ correo: ci(correo), estado: 'PENDIENTE' })).codigo_autorizacion;
const totalUsuarios = async () => (await A('GET', '/api/usuarios')).cuerpo.length;

let doc = 70000;
/** Un empleado normal (sin acceso), como los que ya existen en la lista de empleados. */
const empleadoNormal = async (extra = {}) => {
  doc += 1;
  const r = await A('POST', '/api/empleados', { nombre_completo: `Empleado Normal ${doc}`, tipo_documento: 'CC', numero_documento: String(doc), cargo: 'Fundidor', fecha_ingreso: '2026-10-20', ...extra });
  assert.equal(r.status, 201, JSON.stringify(r.cuerpo));
  return r.cuerpo;
};
const darAcceso = (id, cuerpo) => A('POST', `/api/empleados/${id}/dar-acceso`, cuerpo);
const intactoSinAcceso = async (id) => {
  const e = (await A('GET', `/api/empleados/${id}`)).cuerpo;
  assert.equal(e.con_acceso, false, 'el empleado no debe quedar con acceso');
  assert.ok(!e.id_usuario);
  return e;
};

test('darle acceso a un empleado normal: hace todo el proceso (usuario inactivo, rol del cargo, código por correo) y cambia de lista', async () => {
  const e = await empleadoNormal({ correo: 'carlos.normal@mmmetalsgold.com', telefono: '3001234567' });
  assert.equal(e.con_acceso, false);
  assert.equal((await A('GET', '/api/empleados?acceso=no')).cuerpo.some((x) => x.id_empleado === e.id_empleado), true);
  const usuariosAntes = await totalUsuarios();
  const correosAntes = enviados.length;

  const r = await darAcceso(e.id_empleado, { cargo: 'Contador', contrasena: 'Carlos12345' });
  assert.equal(r.status, 200, JSON.stringify(r.cuerpo));
  assert.equal(r.cuerpo.con_acceso, true);
  assert.equal(r.cuerpo.correo_pendiente, true);
  assert.equal(r.cuerpo.codigo_enviado, true);
  assert.equal(r.cuerpo.cargo, 'Contador'); // en un empleado con acceso el cargo es su rol
  assert.equal(r.cuerpo.id_empleado, e.id_empleado);
  assert.equal(r.cuerpo.numero_documento, e.numero_documento); // sus demás datos no cambian
  assert.equal(r.cuerpo.tipo_documento, 'CC');

  // Se creó su usuario: inactivo, con el rol del cargo, mismos datos y correo pendiente.
  assert.equal(await totalUsuarios(), usuariosAntes + 1);
  const u = await usuarioPorCorreo('carlos.normal@mmmetalsgold.com');
  assert.equal(u.estado, 'INACTIVO');
  assert.equal(u.rol, 'Contador');
  assert.equal(u.nombre_completo, e.nombre_completo);
  assert.equal(u.correo_pendiente, true);
  assert.equal(r.cuerpo.id_usuario, u.id_usuario);

  // Cambió de lista: ya no está entre los normales y sí entre los de acceso.
  assert.equal((await A('GET', '/api/empleados?acceso=no')).cuerpo.some((x) => x.id_empleado === e.id_empleado), false);
  assert.equal((await A('GET', '/api/empleados?acceso=si')).cuerpo.some((x) => x.id_empleado === e.id_empleado), true);
  const consulta = (await A('GET', `/api/empleados/${e.id_empleado}`)).cuerpo;
  assert.equal(consulta.con_acceso, true);
  assert.equal(consulta.correo_pendiente, true);

  // Le llegó el código de confirmación a su correo.
  assert.equal(enviados.length, correosAntes + 1);
  const m = enviados[enviados.length - 1];
  assert.equal(m.para, 'carlos.normal@mmmetalsgold.com');
  assert.match(m.asunto, /Confirma tu correo/);
  assert.ok(m.texto.includes(await codigoDe('carlos.normal@mmmetalsgold.com')));

  // Antes de confirmar no puede entrar; al escribir el código su usuario se activa y entra con la contraseña definida.
  const sin = await P('POST', '/api/auth/login', { correo: 'carlos.normal@mmmetalsgold.com', contrasena: 'Carlos12345' });
  assert.equal(sin.status, 403);
  assert.equal(sin.cuerpo.error.codigo, 'CORREO_SIN_VERIFICAR');
  const ok = await P('POST', '/api/auth/verificar-correo', { correo: 'carlos.normal@mmmetalsgold.com', codigo: await codigoDe('carlos.normal@mmmetalsgold.com'), contrasena: 'Carlos12345' });
  assert.equal(ok.status, 200, JSON.stringify(ok.cuerpo));
  assert.equal((await usuarioPorCorreo('carlos.normal@mmmetalsgold.com')).estado, 'ACTIVO');
  assert.equal((await P('POST', '/api/auth/login', { correo: 'carlos.normal@mmmetalsgold.com', contrasena: 'Carlos12345' })).status, 200);
  assert.equal((await A('GET', `/api/empleados/${e.id_empleado}`)).cuerpo.correo_pendiente, false);
});

test('si el empleado no tenía correo (o se quiere otro), se pide en el mismo paso y se guarda en el empleado y en su usuario', async () => {
  const sinCorreo = await empleadoNormal();
  const antes = await totalUsuarios();
  // Sin correo en el empleado ni en la petición: no se puede (es con lo que inicia sesión).
  const falta = await darAcceso(sinCorreo.id_empleado, { cargo: 'Abogado', contrasena: 'Abogado12345' });
  assert.equal(falta.status, 400);
  assert.equal(falta.cuerpo.error.detalles[0].campo, 'correo');
  await intactoSinAcceso(sinCorreo.id_empleado);
  assert.equal(await totalUsuarios(), antes);

  const r = await darAcceso(sinCorreo.id_empleado, { cargo: 'Abogado', correo: 'Nuevo.Correo@MMMetalsGold.com', contrasena: 'Abogado12345' });
  assert.equal(r.status, 200, JSON.stringify(r.cuerpo));
  assert.equal(r.cuerpo.correo, 'nuevo.correo@mmmetalsgold.com');
  assert.equal((await A('GET', `/api/empleados/${sinCorreo.id_empleado}`)).cuerpo.correo, 'nuevo.correo@mmmetalsgold.com');
  assert.equal((await usuarioPorCorreo('nuevo.correo@mmmetalsgold.com')).rol, 'Abogado');

  // Un empleado con un correo viejo puede entrar con otro distinto.
  const conViejo = await empleadoNormal({ correo: 'viejo@mmmetalsgold.com' });
  const r2 = await darAcceso(conViejo.id_empleado, { cargo: 'Subadministrador', correo: 'actual@mmmetalsgold.com', contrasena: 'Subadmin12345' });
  assert.equal(r2.status, 200, JSON.stringify(r2.cuerpo));
  assert.equal(r2.cuerpo.correo, 'actual@mmmetalsgold.com');
  assert.equal((await usuarioPorCorreo('actual@mmmetalsgold.com')).rol, 'Subadministrador');
  assert.equal(await usuarioPorCorreo('viejo@mmmetalsgold.com'), undefined);
});

test('datos inválidos: se rechaza y el empleado queda exactamente como estaba (sin usuario)', async () => {
  const e = await empleadoNormal({ correo: 'invalido.caso@mmmetalsgold.com' });
  const antes = await totalUsuarios();
  const correosAntes = enviados.length;
  const caso = async (cuerpo, status, campo) => {
    const r = await darAcceso(e.id_empleado, cuerpo);
    assert.equal(r.status, status, JSON.stringify(r.cuerpo));
    if (campo) assert.equal(r.cuerpo.error.detalles[0].campo, campo);
    await intactoSinAcceso(e.id_empleado);
  };
  // (Ya no se pide contraseña al dar acceso: la crea el empleado al confirmar su correo. Si alguien manda una, debe ser válida.)
  await caso({ cargo: 'Contador', contrasena: 'corta1' }, 400, 'contrasena');            // contraseña débil
  await caso({ cargo: 'Contador', contrasena: 'sololetrasaqui' }, 400, 'contrasena');
  await caso({ contrasena: 'Valida12345' }, 400, 'cargo');                                // sin cargo
  await caso({ cargo: 'Fundidor', contrasena: 'Valida12345' }, 400, 'cargo');            // un cargo que no es un rol de acceso
  await caso({ cargo: 'Contador', correo: 'esto-no-es-un-correo', contrasena: 'Valida12345' }, 400, 'correo');
  // El correo de otro usuario del sistema no se puede usar.
  await caso({ cargo: 'Contador', correo: 'admin@mmmetalsgold.com', contrasena: 'Valida12345' }, 400, 'correo');
  assert.equal(await totalUsuarios(), antes);
  assert.equal(enviados.length, correosAntes); // y no salió ningún correo
});

test('no se puede dar acceso dos veces, ni a un empleado inactivo, ni a uno que no existe', async () => {
  const e = await empleadoNormal({ correo: 'doble.acceso@mmmetalsgold.com' });
  assert.equal((await darAcceso(e.id_empleado, { cargo: 'Contador', contrasena: 'Doble12345' })).status, 200);
  const antes = await totalUsuarios();
  const otra = await darAcceso(e.id_empleado, { cargo: 'Abogado', contrasena: 'Doble12345' });
  assert.equal(otra.status, 409);
  assert.match(otra.cuerpo.error.mensaje, /ya tiene acceso/);
  assert.equal(await totalUsuarios(), antes);

  const inactivo = await empleadoNormal({ correo: 'inactivo.caso@mmmetalsgold.com' });
  assert.equal((await A('PATCH', `/api/empleados/${inactivo.id_empleado}/estado`, { estado: 'INACTIVO' })).status, 200);
  const r = await darAcceso(inactivo.id_empleado, { cargo: 'Contador', contrasena: 'Inactivo12345' });
  assert.equal(r.status, 409);
  assert.match(r.cuerpo.error.mensaje, /inactivo/);
  await intactoSinAcceso(inactivo.id_empleado);

  assert.equal((await darAcceso(987654, { cargo: 'Contador', contrasena: 'Nadie123456' })).status, 404);
  assert.equal((await darAcceso('abc', { cargo: 'Contador', contrasena: 'Nadie123456' })).status, 400);
});

test('si dos administradores lo hacen a la vez, el segundo recibe un 409 (el empleado ya tiene acceso)', async () => {
  const e = await empleadoNormal({ correo: 'carrera.caso@mmmetalsgold.com' });
  // Se simula que otro administrador enlazó al empleado justo antes: la actualización condicional no encuentra nada.
  const original = Empleado.updateWhere.bind(Empleado);
  Empleado.updateWhere = async () => 0;
  try {
    const r = await darAcceso(e.id_empleado, { cargo: 'Contador', contrasena: 'Carrera12345' });
    assert.equal(r.status, 409);
    assert.match(r.cuerpo.error.mensaje, /ya tiene acceso/);
  } finally {
    Empleado.updateWhere = original;
  }
});

test('si el correo no sale, el acceso queda dado igual y se puede reenviar el código', async () => {
  const e = await empleadoNormal({ correo: 'sin.correo.sale@mmmetalsgold.com' });
  correoCaido = true;
  let r;
  try {
    r = await darAcceso(e.id_empleado, { cargo: 'Contador', contrasena: 'SinSmtp12345' });
  } finally {
    correoCaido = false;
  }
  assert.equal(r.status, 200, JSON.stringify(r.cuerpo));
  assert.equal(r.cuerpo.codigo_enviado, false);
  assert.equal(r.cuerpo.correo_pendiente, true);
  assert.equal((await usuarioPorCorreo('sin.correo.sale@mmmetalsgold.com')).estado, 'INACTIVO');
  // Recién dado el acceso hay que esperar un minuto entre envíos (regla de siempre); se simula que ya pasó.
  assert.equal((await A('POST', `/api/empleados/${e.id_empleado}/reenviar-codigo`)).status, 429);
  const pendiente = await VerificacionCodigo.findOne({ correo: ci('sin.correo.sale@mmmetalsgold.com'), estado: 'PENDIENTE' });
  await VerificacionCodigo.update(pendiente.id_verificacion, { fecha_creacion: new Date(Date.now() - 120000).toISOString() });
  const reenvio = await A('POST', `/api/empleados/${e.id_empleado}/reenviar-codigo`);
  assert.equal(reenvio.status, 200);
  assert.equal(reenvio.cuerpo.enviado, true);
});

test('exige el permiso de crear usuarios (editar empleados no basta) y estar con sesión', async () => {
  const e = await empleadoNormal({ correo: 'permiso.caso@mmmetalsgold.com' });
  // Un rol que puede editar empleados pero NO crear usuarios.
  const rol = await A('POST', '/api/roles', { nombre: 'Solo Empleados', descripcion: 'Edita empleados', permisos: ['empleados.ver', 'empleados.editar'] });
  assert.equal(rol.status, 201, JSON.stringify(rol.cuerpo));
  const u = await A('POST', '/api/usuarios', { nombre_completo: 'Ana Solo Empleados', correo: 'ana.solo@mmmetalsgold.com', telefono: '', contrasena: 'Ana1234567', id_rol: rol.cuerpo.id_rol, estado: 'ACTIVO' });
  assert.equal(u.status, 201, JSON.stringify(u.cuerpo));
  const token = await s.loginComo({ correo: 'ana.solo@mmmetalsgold.com', contrasena: 'Ana1234567' });

  const r = await s.api('POST', `/api/empleados/${e.id_empleado}/dar-acceso`, { token, cuerpo: { cargo: 'Contador', contrasena: 'Permiso12345' } });
  assert.equal(r.status, 403);
  await intactoSinAcceso(e.id_empleado);
  assert.equal((await s.api('POST', `/api/empleados/${e.id_empleado}/dar-acceso`, { cuerpo: { cargo: 'Contador', contrasena: 'Permiso12345' } })).status, 401);
});
