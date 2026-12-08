const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarServidor } = require('./helpers'); // primero: fija NODE_ENV=test antes de cargar el resto
const mailer = require('../src/utils/mailer');
const VerificacionCodigo = require('../src/models/VerificacionCodigo');
const Usuario = require('../src/models/Usuario');
const { ci } = require('../src/models/criterios');

// Se intercepta el envío de correos para leer el código que recibiría el empleado.
const enviados = [];
let correoCaido = false;
let correoLentoMs = 0; // simula un SMTP que tarda en responder
mailer.enviarCorreo = async (m) => {
  if (correoLentoMs) await new Promise((r) => setTimeout(r, correoLentoMs));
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

const formulario = (extra = {}) => ({
  nombre_completo: 'Marta Confirma', cargo: 'Abogado', correo: 'marta.confirma@mmmetalsgold.com', telefono: '',
  fecha_ingreso: '2026-10-20', con_acceso: true, contrasena: 'Marta12345', ...extra,
});
const filaDe = (correo) => VerificacionCodigo.findOne({ correo: ci(correo), estado: 'PENDIENTE' });
const codigoDe = async (correo) => (await filaDe(correo)).codigo_autorizacion;
const intentarLogin = (correo, contrasena) => P('POST', '/api/auth/login', { correo, contrasena });
const usuarioPorCorreo = async (correo) => (await A('GET', '/api/usuarios')).cuerpo.find((u) => u.correo === correo);

let idEmpleado;

test('al crear un empleado con acceso: el usuario nace inactivo, se guarda el código y se envía por correo', async () => {
  const antes = enviados.length;
  const f = formulario();
  const r = await A('POST', '/api/empleados', f);
  assert.equal(r.status, 201);
  idEmpleado = r.cuerpo.id_empleado;
  assert.equal(r.cuerpo.con_acceso, true);
  assert.equal(r.cuerpo.correo_pendiente, true);
  assert.equal(r.cuerpo.codigo_enviado, true);

  const u = await usuarioPorCorreo(f.correo);
  assert.equal(u.estado, 'INACTIVO');
  assert.equal(u.correo_pendiente, true);
  assert.equal(u.rol, 'Abogado');

  // La fila queda en verificacion_codigo: 6 dígitos, sin intentos y con vencimiento a futuro.
  const fila = await filaDe(f.correo);
  assert.match(fila.codigo_autorizacion, /^\d{6}$/);
  assert.equal(fila.intentos, 0);
  assert.ok(new Date(fila.fecha_expiracion).getTime() > Date.now());

  // El correo llega a quien corresponde, con el código, el diseño y el enlace a la pantalla de confirmación.
  assert.equal(enviados.length, antes + 1);
  const m = enviados[enviados.length - 1];
  assert.equal(m.para, f.correo);
  assert.match(m.asunto, /Confirma tu correo/);
  assert.ok(m.texto.includes(fila.codigo_autorizacion));
  assert.ok(m.html.includes(fila.codigo_autorizacion));
  assert.match(m.html, /Un sistema, toda tu operación/);
  assert.match(m.texto, /verificar-correo\?correo=/);
  assert.equal(m.adjuntos[0].cid, 'logo-goldmetals');
});

test('antes de confirmar el correo no puede entrar, y el login le dice qué le falta', async () => {
  const f = formulario();
  const r = await intentarLogin(f.correo, f.contrasena);
  assert.equal(r.status, 403);
  assert.equal(r.cuerpo.error.codigo, 'CORREO_SIN_VERIFICAR');
  assert.match(r.cuerpo.error.mensaje, /Confirma tu correo/);
  // Con una contraseña incorrecta sigue siendo el mismo 401 de siempre (no se delata nada).
  assert.equal((await intentarLogin(f.correo, 'Incorrecta99')).status, 401);
});

test('el empleado aparece con correo pendiente en la lista y en la consulta', async () => {
  const lista = await A('GET', '/api/empleados');
  assert.equal(lista.cuerpo.find((e) => e.id_empleado === idEmpleado).correo_pendiente, true);
  assert.equal((await A('GET', `/api/empleados/${idEmpleado}`)).cuerpo.correo_pendiente, true);
  // Un empleado normal nunca queda pendiente.
  const normal = await A('POST', '/api/empleados', { nombre_completo: 'Pedro Sin Acceso', cargo: 'Fundidor', fecha_ingreso: '2026-10-20' });
  assert.equal(normal.status, 201);
  assert.equal(normal.cuerpo.correo_pendiente, false);
  assert.equal(normal.cuerpo.codigo_enviado, undefined);
});

test('no se puede activar el usuario a mano mientras no confirme el correo', async () => {
  const f = formulario();
  const u = await usuarioPorCorreo(f.correo);
  const r = await A('PUT', `/api/usuarios/${u.id_usuario}`, { estado: 'ACTIVO' });
  assert.equal(r.status, 400);
  assert.equal(r.cuerpo.error.detalles[0].campo, 'estado');
  assert.equal((await usuarioPorCorreo(f.correo)).estado, 'INACTIVO');
});

test('editar al empleado (o cambiarle el estado) no activa a su usuario sin confirmar', async () => {
  const f = formulario();
  const e = await A('PUT', `/api/empleados/${idEmpleado}`, { telefono: '3001112233' });
  assert.equal(e.status, 200);
  assert.equal(e.cuerpo.correo_pendiente, true);
  assert.equal((await usuarioPorCorreo(f.correo)).estado, 'INACTIVO');

  assert.equal((await A('PATCH', `/api/empleados/${idEmpleado}/estado`, { estado: 'INACTIVO' })).status, 200);
  assert.equal((await A('PATCH', `/api/empleados/${idEmpleado}/estado`, { estado: 'ACTIVO' })).status, 200);
  const u = await usuarioPorCorreo(f.correo);
  assert.equal(u.estado, 'INACTIVO'); // el empleado está activo, pero su usuario espera el código
  assert.equal(u.correo_pendiente, true);
});

test('código equivocado: cuenta el intento y a los 5 se anula hasta pedir uno nuevo', async () => {
  const f = formulario();
  const correcto = await codigoDe(f.correo);
  const malo = correcto === '000000' ? '111111' : '000000';

  const r1 = await P('POST', '/api/auth/verificar-correo', { contrasena: f.contrasena, correo: f.correo, codigo: malo });
  assert.equal(r1.status, 400);
  assert.equal(r1.cuerpo.error.detalles[0].campo, 'codigo');
  assert.match(r1.cuerpo.error.detalles[0].mensaje, /Te quedan 4 intentos/);
  assert.equal((await filaDe(f.correo)).intentos, 1);

  for (let i = 0; i < 4; i += 1) await P('POST', '/api/auth/verificar-correo', { contrasena: f.contrasena, correo: f.correo, codigo: malo });
  // Con los 5 intentos gastados ya ni el código correcto sirve.
  const r = await P('POST', '/api/auth/verificar-correo', { contrasena: f.contrasena, correo: f.correo, codigo: correcto });
  assert.equal(r.status, 400);
  assert.match(r.cuerpo.error.detalles[0].mensaje, /intentos permitidos/);
  assert.equal((await usuarioPorCorreo(f.correo)).estado, 'INACTIVO');
});

test('datos mal formados dan 400 y un correo sin confirmación pendiente da el mismo error genérico', async () => {
  const f = formulario();
  assert.equal((await P('POST', '/api/auth/verificar-correo', { contrasena: f.contrasena, correo: f.correo, codigo: '12ab' })).status, 400);
  assert.equal((await P('POST', '/api/auth/verificar-correo', { contrasena: 'Clave12345', correo: 'malo', codigo: '123456' })).status, 400);
  const desconocido = await P('POST', '/api/auth/verificar-correo', { contrasena: 'Clave12345', correo: 'nadie@nada.com', codigo: '123456' });
  const activo = await P('POST', '/api/auth/verificar-correo', { contrasena: 'Clave12345', correo: 'contador@mmmetalsgold.com', codigo: '123456' });
  assert.equal(desconocido.status, 400);
  assert.deepEqual(desconocido.cuerpo, activo.cuerpo); // no se revela qué correos existen
});

test('reenviar el código: el administrador lo pide con espera de un minuto y el código anterior deja de servir', async () => {
  const f = formulario();
  const viejo = await codigoDe(f.correo);

  // Recién creado: hay que esperar un minuto entre envíos.
  const pronto = await A('POST', `/api/empleados/${idEmpleado}/reenviar-codigo`);
  assert.equal(pronto.status, 429);

  // Se simula que ya pasó el minuto.
  const fila = await filaDe(f.correo);
  await VerificacionCodigo.update(fila.id_verificacion, { fecha_creacion: new Date(Date.now() - 120000).toISOString() });
  const antes = enviados.length;
  const r = await A('POST', `/api/empleados/${idEmpleado}/reenviar-codigo`);
  assert.equal(r.status, 200);
  assert.equal(r.cuerpo.enviado, true);
  assert.equal(enviados.length, antes + 1);

  const nuevo = await codigoDe(f.correo);
  assert.ok(enviados[enviados.length - 1].texto.includes(nuevo));
  assert.equal((await filaDe(f.correo)).intentos, 0); // intentos en cero
  assert.equal(await VerificacionCodigo.count({ correo: ci(f.correo) }), 1); // la misma fila: no se acumulan códigos
  if (nuevo !== viejo) {
    assert.equal((await P('POST', '/api/auth/verificar-correo', { contrasena: f.contrasena, correo: f.correo, codigo: viejo })).status, 400);
  }
});

test('reenviar exige permiso y un empleado que de verdad tenga una confirmación pendiente', async () => {
  const sinToken = await s.api('POST', `/api/empleados/${idEmpleado}/reenviar-codigo`);
  assert.equal(sinToken.status, 401);
  const contador = await s.loginComo({ correo: 'contador@mmmetalsgold.com', contrasena: 'Contador12345' });
  assert.equal((await s.api('POST', `/api/empleados/${idEmpleado}/reenviar-codigo`, { token: contador })).status, 403);

  const normal = (await A('GET', '/api/empleados')).cuerpo.find((e) => e.nombre_completo === 'Pedro Sin Acceso');
  assert.equal((await A('POST', `/api/empleados/${normal.id_empleado}/reenviar-codigo`)).status, 409); // sin acceso
  assert.equal((await A('POST', '/api/empleados/99999/reenviar-codigo')).status, 404);
});

test('reenvío público ("no me llegó"): responde igual exista o no el correo y solo escribe al que tiene pendiente', async () => {
  const f = formulario();
  const fila = await filaDe(f.correo);
  await VerificacionCodigo.update(fila.id_verificacion, { fecha_creacion: new Date(Date.now() - 120000).toISOString() });

  const antes = enviados.length;
  const existe = await P('POST', '/api/auth/reenviar-codigo', { correo: f.correo.toUpperCase() });
  const noExiste = await P('POST', '/api/auth/reenviar-codigo', { correo: 'nadie@nada.com' });
  const activo = await P('POST', '/api/auth/reenviar-codigo', { correo: 'contador@mmmetalsgold.com' });
  assert.equal(existe.status, 200);
  assert.deepEqual(existe.cuerpo, noExiste.cuerpo);
  assert.deepEqual(existe.cuerpo, activo.cuerpo);
  await new Promise((ok) => setTimeout(ok, 50)); // el envío no se espera: se deja correr
  assert.equal(enviados.length, antes + 1);
  assert.equal(enviados[enviados.length - 1].para, f.correo);

  // Un segundo pedido seguido no manda otro correo (espera de un minuto).
  await P('POST', '/api/auth/reenviar-codigo', { correo: f.correo });
  await new Promise((ok) => setTimeout(ok, 50));
  assert.equal(enviados.length, antes + 1);
  assert.equal((await P('POST', '/api/auth/reenviar-codigo', { cuerpo: {} })).status, 400);
});

test('un código vencido no sirve, pero se puede pedir uno nuevo', async () => {
  const f = formulario();
  const fila = await filaDe(f.correo);
  await VerificacionCodigo.update(fila.id_verificacion, { fecha_expiracion: new Date(Date.now() - 1000).toISOString(), intentos: 0 });
  const r = await P('POST', '/api/auth/verificar-correo', { contrasena: f.contrasena, correo: f.correo, codigo: fila.codigo_autorizacion });
  assert.equal(r.status, 400);
  assert.match(r.cuerpo.error.detalles[0].mensaje, /venció/);
  assert.equal((await usuarioPorCorreo(f.correo)).estado, 'INACTIVO');

  await VerificacionCodigo.update(fila.id_verificacion, { fecha_creacion: new Date(Date.now() - 120000).toISOString() });
  assert.equal((await A('POST', `/api/empleados/${idEmpleado}/reenviar-codigo`)).status, 200);
  assert.ok(new Date((await filaDe(f.correo)).fecha_expiracion).getTime() > Date.now());
});

test('cambiar el correo de quien no ha confirmado: el código viejo se anula y llega uno nuevo al correo nuevo', async () => {
  const f = formulario();
  const viejo = await codigoDe(f.correo);
  const nuevoCorreo = 'marta.nueva@mmmetalsgold.com';
  const antes = enviados.length;

  const r = await A('PUT', `/api/empleados/${idEmpleado}`, { correo: nuevoCorreo });
  assert.equal(r.status, 200);
  assert.equal(r.cuerpo.correo_pendiente, true);
  await new Promise((ok) => setTimeout(ok, 50));

  assert.equal(await filaDe(f.correo), null);
  assert.equal(await VerificacionCodigo.count({ correo: ci(f.correo) }), 0);
  const fila = await filaDe(nuevoCorreo);
  assert.ok(fila);
  assert.equal(enviados.length, antes + 1);
  assert.equal(enviados[enviados.length - 1].para, nuevoCorreo);
  assert.equal((await P('POST', '/api/auth/verificar-correo', { contrasena: f.contrasena, correo: f.correo, codigo: viejo })).status, 400);

  // Se vuelve al correo original para seguir con el flujo.
  assert.equal((await A('PUT', `/api/empleados/${idEmpleado}`, { correo: f.correo })).status, 200);
  assert.equal(await filaDe(nuevoCorreo), null);
  assert.ok(await filaDe(f.correo));
});

test('con el código correcto el correo queda confirmado, el usuario se activa y ya puede entrar', async () => {
  const f = formulario();
  const codigo = await codigoDe(f.correo);
  // El código se acepta aunque lo copien con espacios o guion, y el correo sin importar mayúsculas.
  const r = await P('POST', '/api/auth/verificar-correo', { contrasena: f.contrasena, correo: f.correo.toUpperCase(), codigo: `${codigo.slice(0, 3)} ${codigo.slice(3)}` });
  assert.equal(r.status, 200);
  assert.match(r.cuerpo.mensaje, /Correo confirmado/);

  const u = await usuarioPorCorreo(f.correo);
  assert.equal(u.estado, 'ACTIVO');
  assert.equal(u.correo_pendiente, false);
  assert.equal(await filaDe(f.correo), null);
  assert.equal((await VerificacionCodigo.findOne({ correo: ci(f.correo) })).estado, 'VERIFICADO');
  assert.equal((await A('GET', `/api/empleados/${idEmpleado}`)).cuerpo.correo_pendiente, false);

  const token = await s.loginComo({ correo: f.correo, contrasena: f.contrasena });
  assert.ok(token);
  const yo = await s.api('GET', '/api/auth/me', { token });
  assert.equal(yo.status, 200);
  assert.equal(yo.cuerpo.usuario.rol, 'Abogado');

  // El código solo sirve una vez.
  assert.equal((await P('POST', '/api/auth/verificar-correo', { contrasena: f.contrasena, correo: f.correo, codigo })).status, 400);
  // Ya confirmado: reenviar da 409 al administrador y no manda nada por la vía pública.
  assert.equal((await A('POST', `/api/empleados/${idEmpleado}/reenviar-codigo`)).status, 409);
});

test('una vez confirmado, el estado del empleado vuelve a controlar al usuario (inactivar / activar)', async () => {
  const f = formulario();
  assert.equal((await A('PATCH', `/api/empleados/${idEmpleado}/estado`, { estado: 'INACTIVO' })).status, 200);
  assert.equal((await usuarioPorCorreo(f.correo)).estado, 'INACTIVO');
  assert.ok(!(await s.loginComo({ correo: f.correo, contrasena: f.contrasena })));
  // Inactivo por el administrador (no por correo): el mensaje es el de siempre.
  const r = await intentarLogin(f.correo, f.contrasena);
  assert.equal(r.status, 403);
  assert.equal(r.cuerpo.error.codigo, 'PROHIBIDO');

  assert.equal((await A('PATCH', `/api/empleados/${idEmpleado}/estado`, { estado: 'ACTIVO' })).status, 200);
  assert.equal((await usuarioPorCorreo(f.correo)).estado, 'ACTIVO');
  assert.ok(await s.loginComo({ correo: f.correo, contrasena: f.contrasena }));
});

test('eliminar al empleado borra su usuario y todo rastro de su confirmación', async () => {
  const f = formulario();
  assert.equal((await A('DELETE', `/api/empleados/${idEmpleado}`)).status, 204);
  assert.equal(await usuarioPorCorreo(f.correo), undefined);
  assert.equal(await VerificacionCodigo.count({ correo: ci(f.correo) }), 0);
});

test('eliminar a alguien que nunca confirmó también limpia el código pendiente', async () => {
  const f = formulario({ nombre_completo: 'Nunca Confirma', correo: 'nunca@mmmetalsgold.com' });
  const c = await A('POST', '/api/empleados', f);
  assert.equal(c.status, 201);
  assert.ok(await filaDe(f.correo));
  assert.equal((await A('DELETE', `/api/empleados/${c.cuerpo.id_empleado}`)).status, 204);
  assert.equal(await VerificacionCodigo.count({ correo: ci(f.correo) }), 0);
  assert.equal(await Usuario.findOne({ correo: ci(f.correo) }), null);
});

test('si el correo no sale (SMTP caído) el empleado queda registrado y el administrador puede reenviar después', async () => {
  const f = formulario({ nombre_completo: 'Sin Correo', correo: 'sincorreo@mmmetalsgold.com' });
  correoCaido = true;
  const c = await A('POST', '/api/empleados', f);
  correoCaido = false;
  assert.equal(c.status, 201);
  assert.equal(c.cuerpo.codigo_enviado, false);
  assert.equal(c.cuerpo.correo_pendiente, true);
  assert.ok(await filaDe(f.correo));

  const fila = await filaDe(f.correo);
  await VerificacionCodigo.update(fila.id_verificacion, { fecha_creacion: new Date(Date.now() - 120000).toISOString() });
  const r = await A('POST', `/api/empleados/${c.cuerpo.id_empleado}/reenviar-codigo`);
  assert.equal(r.status, 200);
  assert.equal(r.cuerpo.enviado, true);
  await A('DELETE', `/api/empleados/${c.cuerpo.id_empleado}`);
});

test('un empleado con acceso creado INACTIVO se confirma pero su usuario sigue inactivo', async () => {
  const f = formulario({
    nombre_completo: 'Retirado Pronto', correo: 'retirado@mmmetalsgold.com', estado: 'INACTIVO', fecha_finalizacion: '2026-10-25',
  });
  const c = await A('POST', '/api/empleados', f);
  assert.equal(c.status, 201);
  const r = await P('POST', '/api/auth/verificar-correo', { contrasena: f.contrasena, correo: f.correo, codigo: await codigoDe(f.correo) });
  assert.equal(r.status, 200);
  assert.match(r.cuerpo.mensaje, /reactive/);
  assert.equal((await usuarioPorCorreo(f.correo)).estado, 'INACTIVO');
  await A('DELETE', `/api/empleados/${c.cuerpo.id_empleado}`);
});

test('crear un usuario desde el módulo Usuarios sigue siendo inmediato (no pide confirmación)', async () => {
  const r = await A('POST', '/api/usuarios', {
    nombre_completo: 'Usuario Directo', correo: 'directo@mmmetalsgold.com', telefono: '', contrasena: 'Directo12345', rol: 'Contador',
  });
  assert.equal(r.status, 201);
  assert.equal(r.cuerpo.estado, 'ACTIVO');
  assert.ok(await s.loginComo({ correo: 'directo@mmmetalsgold.com', contrasena: 'Directo12345' }));
});

test('si el SMTP es lento, registrar al empleado NO espera al correo (responde en ~1 s, no en lo que tarde el SMTP)', async () => {
  const f = formulario({ nombre_completo: 'Correo Lento', correo: 'lento@mmmetalsgold.com' });
  correoLentoMs = 3000;
  const inicio = Date.now();
  const c = await A('POST', '/api/empleados', f);
  const ms = Date.now() - inicio;
  correoLentoMs = 0;
  assert.equal(c.status, 201);
  assert.ok(ms < 2500, `tardó ${ms} ms: no debe esperar los 3000 ms del SMTP`);
  assert.equal(c.cuerpo.codigo_enviado, true); // va en camino
  assert.equal(c.cuerpo.correo_pendiente, true);
  assert.ok(await filaDe(f.correo));
  await new Promise((r) => setTimeout(r, 2200)); // el correo termina de salir por detrás
  assert.ok(enviados.some((m) => m.para === f.correo));
  await A('DELETE', `/api/empleados/${c.cuerpo.id_empleado}`);
});

test('el administrador no pone contraseña: el empleado la crea al confirmar el código (y es obligatoria)', async () => {
  const f = formulario({ nombre_completo: 'Laura Propia', correo: 'laura.propia@mmmetalsgold.com', contrasena: undefined });
  const creado = await A('POST', '/api/empleados', f); // sin contraseña
  assert.equal(creado.status, 201);
  const codigo = await codigoDe(f.correo);

  // Sin contraseña o con una que no cumple las reglas se rechaza y el código NO se gasta (sigue pendiente).
  const sin = await P('POST', '/api/auth/verificar-correo', { correo: f.correo, codigo });
  assert.equal(sin.status, 400);
  assert.equal(sin.cuerpo.error.detalles[0].campo, 'contrasena');
  const mala = await P('POST', '/api/auth/verificar-correo', { correo: f.correo, codigo, contrasena: 'corta' });
  assert.equal(mala.status, 400);
  assert.ok(await filaDe(f.correo));

  const ok = await P('POST', '/api/auth/verificar-correo', { correo: f.correo, codigo, contrasena: 'MiClave2026' });
  assert.equal(ok.status, 200);
  assert.match(ok.cuerpo.mensaje, /contraseña quedó guardada/);

  assert.equal((await usuarioPorCorreo(f.correo)).estado, 'ACTIVO');
  assert.equal((await intentarLogin(f.correo, 'MiClave2026')).status, 200); // entra con la suya
  await A('DELETE', `/api/empleados/${creado.cuerpo.id_empleado}`);
});
