const Usuario = require('../models/Usuario');
const Rol = require('../models/Rol');
const UsuarioRol = require('../models/UsuarioRol');
const RecuperacionContrasena = require('../models/RecuperacionContrasena');
const { ci, ne } = require('../models/criterios');
const { transaccion } = require('../config/db');
const cacheContexto = require('../utils/cacheContexto');
const { hashPassword } = require('../utils/passwordUtils');
const { correoAdminPrincipal, rolAdmin } = require('../config/auth');
const verificacion = require('./verificacionCorreoService');
const Empleado = require('../models/Empleado');
const { exigirIdentidadDeUsuario, sincronizarEmpleadoDesdeUsuario } = require('./vinculoEmpleadoUsuario');
const { NotFoundError, DuplicadoError, ForbiddenError, ValidationError, ConflictoError } = require('../errors');

const igualCorreo = (c) => String(c || '').trim().toLowerCase();
const igual = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

const esPrincipal = (usuario) => igual(usuario.correo, correoAdminPrincipal);
const esRolAdmin = (rol) => Boolean(rol) && igual(rol.nombre, rolAdmin);

/**
 * Los usuarios con rol Administrador (y siempre la cuenta principal) son de solo consulta:
 * no se editan, no se inactivan y no se eliminan desde el módulo Usuarios.
 */
const esProtegido = (usuario, rol) => esPrincipal(usuario) || esRolAdmin(rol);

/** Igual que esProtegido, pero buscando el rol del usuario en la base. */
async function usuarioProtegido(usuario) {
  return esPrincipal(usuario) || esRolAdmin(await rolDeUsuario(usuario.id_usuario));
}

// El vínculo y la tabla de roles (que es pequeña) se leen A LA VEZ: una sola vuelta a la base remota en vez de dos seguidas.
async function rolDeUsuario(id_usuario) {
  const [vinculo, roles] = await Promise.all([UsuarioRol.findOne({ id_usuario }), Rol.findAll()]);
  return vinculo ? roles.find((r) => r.id_rol === vinculo.id_rol) || null : null;
}

/** Datos que sí se pueden mostrar: nunca la contraseña ni el contador de intentos. */
function aPublico(usuario, rol, permisos) {
  return {
    id_usuario: usuario.id_usuario,
    nombre_completo: usuario.nombre_completo,
    correo: usuario.correo,
    telefono: usuario.telefono,
    estado: usuario.estado,
    protegido: esProtegido(usuario, rol), // la web lo usa para ocultar editar, inactivar y eliminar
    id_rol: rol ? rol.id_rol : null,
    rol: rol ? rol.nombre : null,
    ultimo_acceso: usuario.ultimo_acceso,
    fecha_creacion: usuario.fecha_creacion,
    ...(permisos ? { permisos } : {}),
  };
}

async function exigirCorreoLibre(correo, idExcluido = null) {
  const filtro = { correo: ci(correo) };
  if (idExcluido !== null) filtro.id_usuario = ne(idExcluido);
  if (await Usuario.findOne(filtro)) throw new DuplicadoError('Este correo ya está registrado');
}

/** Busca el rol por id_rol o por nombre (como lo manda la web). */
async function resolverRol({ rol, id_rol }) {
  const encontrado = id_rol !== undefined && id_rol !== null ? await Rol.findById(id_rol) : await Rol.findOne({ nombre: ci(rol) });
  if (!encontrado) throw new ValidationError('Hay datos inválidos', [{ campo: 'rol', mensaje: 'El rol no existe' }]);
  return encontrado;
}

/** Un usuario tiene un solo rol: asignar reemplaza el anterior. */
async function asignarRol(id_usuario, id_rol, { nuevo = false } = {}) {
  await transaccion(async () => {
    if (!nuevo) await UsuarioRol.removeWhere({ id_usuario }); // un usuario recién creado no tiene rol que quitar
    await UsuarioRol.create({ id_usuario, id_rol });
  });
  cacheContexto.invalidar(id_usuario);
}

async function listar() {
  // Cuatro consultas en total (y no una por usuario)
  const [usuarios, vinculos, roles, pendientes] = await Promise.all([
    Usuario.findAll(), UsuarioRol.findAll(), Rol.findAll(), verificacion.correosPendientes(),
  ]);
  const rolPorId = new Map(roles.map((r) => [r.id_rol, r]));
  const rolDe = new Map(vinculos.map((v) => [v.id_usuario, rolPorId.get(v.id_rol) || null]));
  return usuarios.map((u) => ({
    ...aPublico(u, rolDe.get(u.id_usuario) || null),
    correo_pendiente: pendientes.has(igualCorreo(u.correo)), // todavía no confirmó su correo: no puede entrar
  }));
}

async function obtener(id) {
  // El usuario y su rol se piden juntos (antes eran tres consultas una detrás de otra).
  const [usuario, rol] = await Promise.all([Usuario.findById(id), rolDeUsuario(id)]);
  if (!usuario) throw new NotFoundError('Usuario no encontrado');
  return { ...aPublico(usuario, rol), correo_pendiente: Boolean(await verificacion.pendiente(usuario.correo)) };
}

/**
 * opciones.rol: ya se tiene el rol (no hay que buscarlo otra vez).
 * opciones.correoVerificado: quien llama ya comprobó que el correo está libre (la base igual lo impide si se repite).
 */
async function crear(datos, opciones = {}) {
  // El hash (cálculo en el servidor) y las dos revisiones (consultas a la base) se hacen a la vez, no una tras otra.
  const [hash, , rol] = await Promise.all([
    hashPassword(datos.contrasena),
    opciones.correoVerificado ? null : exigirCorreoLibre(datos.correo),
    opciones.rol || resolverRol(datos),
  ]);
  const usuario = await transaccion(async () => {
    const nuevo = await Usuario.create({
      correo: datos.correo,
      nombre_completo: datos.nombre_completo,
      telefono: datos.telefono || null,
      contrasena: hash,
      estado: datos.estado || 'ACTIVO',
      intentos_fallidos: 0,
      ultimo_acceso: null,
      fecha_creacion: new Date().toISOString(),
    });
    await asignarRol(nuevo.id_usuario, rol.id_rol, { nuevo: true });
    return nuevo;
  });
  return aPublico(usuario, rol);
}

/**
 * Edita un usuario. Con { sincronizarEmpleado: true } (lo usa el módulo Usuarios) lo que cambie (nombre, correo, teléfono, rol y
 * ESTADO) se pasa también al empleado al que está ligado, si lo tiene: usuario y empleado van siempre iguales. Inactivar es una
 * ausencia temporal (vacaciones, licencia): el empleado queda INACTIVO pero NO desvinculado (no se le pone fecha de finalización).
 * Desde Empleados no se usa (allí el empleado ya es quien manda y se encarga de su usuario).
 */
async function actualizar(id, cambios, { sincronizarEmpleado = false } = {}) {
  const [actual, rolActual] = await Promise.all([Usuario.findById(id), rolDeUsuario(id)]);
  if (!actual) throw new NotFoundError('Usuario no encontrado');

  // Los administradores no pueden quedar fuera del sistema ni cambiar de rol: solo se consultan.
  if (esProtegido(actual, rolActual)) {
    throw new ForbiddenError('Los usuarios con rol Administrador son de solo consulta: no se pueden editar ni inactivar');
  }

  const quiereCambiarRol = cambios.rol !== undefined || cambios.id_rol !== undefined;
  const rolNuevo = quiereCambiarRol ? await resolverRol(cambios) : null;

  if (cambios.correo !== undefined) await exigirCorreoLibre(cambios.correo, id);

  // Mientras el correo no esté confirmado, el usuario no se puede activar (se activa solo al escribir el código).
  const correoPendiente = await verificacion.pendiente(actual.correo);
  if (correoPendiente && cambios.estado === 'ACTIVO' && actual.estado !== 'ACTIVO') {
    throw new ValidationError('Hay datos inválidos', [{
      campo: 'estado',
      mensaje: 'No se puede activar: el usuario todavía no confirmó su correo. Se activa solo cuando escriba el código que se le envió (puedes reenviárselo).',
    }]);
  }
  // Si cambia el correo de alguien que aún no lo confirmó, el código del correo viejo ya no sirve: se manda uno nuevo al correo nuevo.
  const cambiaCorreo = Boolean(correoPendiente) && cambios.correo !== undefined && igualCorreo(cambios.correo) !== igualCorreo(actual.correo);

  const campos = {};
  for (const c of ['nombre_completo', 'correo', 'estado']) if (cambios[c] !== undefined) campos[c] = cambios[c];
  if (cambios.telefono !== undefined) campos.telefono = cambios.telefono || null;

  if (sincronizarEmpleado) await exigirIdentidadDeUsuario(id, actual, cambios); // nombre y correo no pueden chocar con otra persona
  // El usuario de un empleado DESVINCULADO (con fecha de finalización) no se activa desde aquí: primero se revincula al empleado en Empleados.
  if (sincronizarEmpleado && cambios.estado === 'ACTIVO' && actual.estado !== 'ACTIVO') {
    const ligado = await Empleado.findOne({ id_usuario: id });
    if (ligado && ligado.fecha_finalizacion) {
      throw new ConflictoError(
        `${ligado.nombre_completo} está desvinculado desde el ${String(ligado.fecha_finalizacion).slice(0, 10)}: su usuario no se puede activar. Revincúlalo desde Empleados y su usuario se activa con él.`
      );
    }
  }

  let codigoNuevo = null;
  let empleadoVinculado = false;
  const actualizado = await transaccion(async () => {
    const resultado = await Usuario.update(id, campos);
    if (sincronizarEmpleado) {
      const empleado = await sincronizarEmpleadoDesdeUsuario(id, {
        nombre_completo: cambios.nombre_completo,
        correo: cambios.correo,
        telefono: cambios.telefono,
        estado: cambios.estado,
        rol: rolNuevo ? rolNuevo.nombre : undefined,
      });
      empleadoVinculado = Boolean(empleado);
    }
    if (rolNuevo) await asignarRol(id, rolNuevo.id_rol);
    if (cambiaCorreo) {
      await verificacion.cancelar(actual.correo);
      codigoNuevo = (await verificacion.emitir(resultado.correo)).codigo;
    }
    return resultado;
  });
  cacheContexto.invalidar(id); // estado, rol o datos cambiaron: la próxima petición lee la base
  if (codigoNuevo) {
    verificacion.enviar({ nombre: actualizado.nombre_completo, correo: actualizado.correo, codigo: codigoNuevo })
      .catch((e) => console.error('[correo] No se pudo enviar el código de confirmación:', e.message));
  }
  return { ...aPublico(actualizado, rolNuevo || rolActual), correo_pendiente: Boolean(correoPendiente), empleado_vinculado: empleadoVinculado };
}

/** Elimina un usuario. No permite borrar a un Administrador ni la sesión actual. */
async function eliminar(id, actor) {
  const usuario = await Usuario.findById(id);
  if (!usuario) throw new NotFoundError('Usuario no encontrado');
  if (await usuarioProtegido(usuario)) {
    throw new ForbiddenError('Los usuarios con rol Administrador son de solo consulta: no se pueden eliminar');
  }
  if (actor && actor.id_usuario === usuario.id_usuario) {
    throw new ForbiddenError('No puedes eliminar el usuario con el que tienes la sesión abierta');
  }
  // Un usuario ligado a un empleado se elimina desde Empleados (allí se elimina el empleado con su usuario o solo se le quita el acceso).
  const empleado = await Empleado.findOne({ id_usuario: usuario.id_usuario });
  if (empleado) {
    throw new ConflictoError(`Este usuario pertenece al empleado ${empleado.nombre_completo}: no se elimina desde Usuarios. Ve a Empleados y elimina al empleado, o quítale el acceso al sistema.`);
  }
  // Si el usuario ya tiene historial (pedidos, compras, ventas, movimientos, documentos...), la base lo impide: hay que inactivarlo.
  try {
    await transaccion(async () => {
      await UsuarioRol.removeWhere({ id_usuario: usuario.id_usuario });
      // Los enlaces de «olvidé mi contraseña» que pidió también apuntan al usuario y no son historial: se borran con él
      // (sin esto, quien alguna vez recuperó su contraseña no se podía eliminar nunca).
      await RecuperacionContrasena.removeWhere({ id_usuario: usuario.id_usuario });
      await Usuario.remove(usuario.id_usuario);
      await verificacion.cancelar(usuario.correo); // sin usuario ya no hay nada que confirmar
    });
  } catch (e) {
    if (e instanceof ConflictoError) {
      throw new ConflictoError('No se puede eliminar: este usuario ya tiene registros asociados (pedidos, compras, ventas, movimientos o documentos que hizo). Inactívalo en su lugar.');
    }
    throw e;
  }
  cacheContexto.invalidar(usuario.id_usuario);
}

/** El administrador le reenvía el código de confirmación a un usuario que todavía no confirmó su correo. */
async function reenviarCodigo(id) {
  const usuario = await Usuario.findById(id);
  if (!usuario) throw new NotFoundError('Usuario no encontrado');
  return verificacion.reenviarPorAdmin(usuario);
}

/** El administrador confirma el correo de un usuario sin pedirle el código (y el usuario queda activo). */
async function confirmarCorreo(id) {
  const usuario = await Usuario.findById(id);
  if (!usuario) throw new NotFoundError('Usuario no encontrado');
  return verificacion.confirmarPorAdmin(usuario);
}

/** El Administrador principal solo lo toca su dueño (misma regla que cambiarle la contraseña). */
async function exigirPuedeTocar(actor, id) {
  const usuario = await Usuario.findById(id);
  if (!usuario) throw new NotFoundError('Usuario no encontrado');
  if (actor.id_usuario !== id && (await usuarioProtegido(usuario))) {
    throw new ForbiddenError('Esa acción sobre un Administrador solo la hace su dueño (o con npm run crear-admin)');
  }
}

module.exports = { confirmarCorreo, reenviarCodigo, usuarioProtegido, exigirPuedeTocar, aPublico, exigirCorreoLibre, resolverRol, asignarRol, rolDeUsuario, listar, obtener, crear, actualizar, eliminar };
