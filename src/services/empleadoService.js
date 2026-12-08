const Empleado = require('../models/Empleado');
const Usuario = require('../models/Usuario');
const Cliente = require('../models/Cliente');
const { hoyISO } = require('../utils/fechaUtils');
const Rol = require('../models/Rol');
const crearServicio = require('./crudService');
const tipoService = require('./tipoIdentificacionService');
const usuarioService = require('./usuarioService');
const rolService = require('./rolService');
const permisoService = require('./permisoService');
const verificacion = require('./verificacionCorreoService');
const clienteService = require('./clienteService');
const { validarEmpleado } = require('../validators/empleadoValidator');
const { validarCrear } = require('../validators/usuarioValidator');
const { ne, ci } = require('../models/criterios');
const { transaccion } = require('../config/db');
const { conflictoIdentidad, normalizar } = require('../utils/identidadUtils');
const crypto = require('node:crypto');
const { DuplicadoError, ValidationError, ForbiddenError, NotFoundError, ConflictoError } = require('../errors');

const base = crearServicio({
  modelo: Empleado,
  idCampo: 'id_empleado',
  entidad: 'Empleado',
  usaTipos: true,
  validar: validarEmpleado,
  busqueda: ['nombre_completo', 'numero_documento', 'tipo_documento', 'cargo', 'correo', 'telefono'],
  filtros: ['cargo', 'tipo_documento'],
  csv: [
    { campo: 'id_empleado', titulo: 'ID' },
    { campo: 'nombre_completo', titulo: 'Nombre completo' },
    { campo: 'tipo_documento', titulo: 'Tipo de documento' },
    { campo: 'numero_documento', titulo: 'Número de documento' },
    { campo: 'cargo', titulo: 'Cargo' },
    { campo: 'telefono', titulo: 'Teléfono' },
    { campo: 'correo', titulo: 'Correo' },
    { campo: 'direccion', titulo: 'Dirección' },
    { campo: 'fecha_ingreso', titulo: 'Fecha de ingreso' },
    { campo: 'fecha_finalizacion', titulo: 'Fecha de finalización' },
    { campo: 'estado', titulo: 'Estado' },
  ],
  // Si al editar se pone una fecha de finalización sin decir el estado, el empleado queda INACTIVO.
  alFusionar(body) {
    if (body && body.fecha_finalizacion && body.estado === undefined) return { ...body, estado: 'INACTIVO' };
    return body;
  },
  // Al reactivar a un empleado se borra su fecha de finalización (la base lo exige).
  alActivar: { fecha_finalizacion: null },
  async aFila(d) {
    const tipo = d.tipo_documento ? await tipoService.resolverCodigo(d.tipo_documento) : null;
    return {
      nombre_completo: d.nombre_completo,
      id_tipo_identificacion: tipo ? tipo.id_tipo_identificacion : null,
      numero_documento: d.numero_documento,
      telefono: d.telefono,
      cargo: d.cargo,
      direccion: d.direccion,
      correo: d.correo,
      fecha_ingreso: d.fecha_ingreso,
      fecha_finalizacion: d.fecha_finalizacion,
      estado: d.estado,
    };
  },
  async duplicado(fila, idExcluido) {
    if (!fila.numero_documento) return;
    const filtro = { id_tipo_identificacion: fila.id_tipo_identificacion, numero_documento: fila.numero_documento };
    if (idExcluido !== null) filtro.id_empleado = ne(idExcluido);
    if (await Empleado.findOne(filtro)) throw new DuplicadoError('Ya existe un empleado con ese tipo y número de documento');
  },
});

// ───────────────────────────────────────────────────────────────────────────────────────────────
// EMPLEADOS CON ACCESO AL SISTEMA
// Un empleado "con acceso" tiene un usuario: al registrarlo se crea el usuario (mismo nombre, correo y teléfono, con la
// contraseña que escribe el administrador y el rol que corresponde a su cargo). Quedan unidos por empleados.id_usuario y
// se mantienen iguales: editar el empleado actualiza su usuario, inactivarlo inactiva su usuario y eliminarlo lo elimina.
// El usuario NO nace activo: se crea INACTIVO y se le manda un código de 6 dígitos al correo (tabla verificacion_codigo).
// Cuando el empleado lo escribe (pantalla pública /verificar-correo), el correo queda confirmado y el usuario se activa.
// ───────────────────────────────────────────────────────────────────────────────────────────────

const CARGOS_ACCESO = ['Contador', 'Abogado', 'Subadministrador'];

/**
 * El administrador ya no define la contraseña de un empleado con acceso: la crea el propio empleado al confirmar el código de su
 * correo. Mientras tanto el usuario (que nace INACTIVO) lleva una contraseña aleatoria que nadie conoce, solo para cumplir la base.
 * (Si alguna integración todavía manda una contraseña, se respeta.)
 */
const contrasenaInicial = (dada) => (typeof dada === 'string' && dada !== '' ? dada : `Aa1${crypto.randomBytes(24).toString('hex')}`);

const invalido = (campo, mensaje) => new ValidationError('Hay datos inválidos', [{ campo, mensaje }]);
const esAcceso = (v) => v === true || v === 'true' || v === 1;
const tieneUsuario = (fila) => fila.id_usuario !== null && fila.id_usuario !== undefined;
/** correo_pendiente: el empleado todavía no escribió el código de confirmación de su correo (su usuario sigue inactivo). */
const conAcceso = (fila, pendientes = null) => ({
  ...fila,
  con_acceso: tieneUsuario(fila),
  correo_pendiente: Boolean(pendientes) && tieneUsuario(fila) && pendientes.has(String(fila.correo || '').trim().toLowerCase()),
});

/** Las acciones sobre el usuario del empleado exigen también el permiso del módulo Usuarios (evita escalar privilegios). */
function exigirPermiso(actor, permiso, mensaje) {
  if (actor && !(actor.permisos || []).includes(permiso)) throw new ForbiddenError(mensaje);
}

function cargoDeAcceso(valor) {
  const t = String(valor || '').trim().toLowerCase();
  const cargo = CARGOS_ACCESO.find((c) => c.toLowerCase() === t);
  if (!cargo) throw invalido('cargo', 'Elige el cargo: Contador, Abogado o Subadministrador');
  return cargo;
}

/** El Subadministrador no viene en los datos iniciales: se crea la primera vez que se necesita (el administrador puede ajustarlo en Roles). */
async function crearRolSubadministrador() {
  const todos = await permisoService.todosLosPermisos();
  // Puede operar todos los módulos, pero no administrar roles ni usuarios.
  const permisos = todos.filter((p) => !p.startsWith('roles.') && !p.startsWith('usuarios.'));
  try {
    await rolService.crear({
      nombre: 'Subadministrador',
      descripcion: 'Opera todos los módulos, pero no administra roles ni usuarios.',
      permisos,
    });
  } catch (e) {
    if (!(e instanceof DuplicadoError)) throw e; // si otro lo creó a la vez, se usa ese
  }
  return Rol.findOne({ nombre: ci('Subadministrador') });
}

async function rolDeCargo(cargo) {
  let rol = await Rol.findOne({ nombre: ci(cargo) });
  if (!rol && cargo === 'Subadministrador') rol = await crearRolSubadministrador();
  if (!rol) throw invalido('cargo', `El rol ${cargo} no existe: créalo primero en el módulo Roles`);
  if (rol.estado !== 'ACTIVO') throw invalido('cargo', `El rol ${cargo} está inactivo: actívalo en Roles para poder asignarlo`);
  return rol;
}

/** Valida que nombre y correo no choquen con ningún otro usuario ni empleado (ver identidadUtils). */
async function exigirIdentidadLibre({ nombre, correo, idEmpleado = null, idUsuario = null }) {
  if (!String(correo || '').trim()) return; // sin correo no hay nada que comparar: se evita leer todos los usuarios y empleados
  const [usuarios, empleados] = await Promise.all([Usuario.findAll(), Empleado.findAll()]);
  const otros = [
    ...usuarios
      .filter((u) => u.id_usuario !== idUsuario)
      .map((u) => ({ nombre: u.nombre_completo, correo: u.correo, origen: 'usuario' })),
    ...empleados
      .filter((e) => e.id_empleado !== idEmpleado && !(idUsuario !== null && e.id_usuario === idUsuario))
      .map((e) => ({ nombre: e.nombre_completo, correo: e.correo, origen: 'empleado' })),
  ];
  const choque = conflictoIdentidad({ nombre, correo }, otros);
  if (choque) throw invalido(choque.campo, choque.mensaje);
}

const listar = async (query = {}) => {
  const [lista, pendientes] = await Promise.all([base.listar(query), verificacion.correosPendientes()]);
  let filas = lista.map((f) => conAcceso(f, pendientes));
  const acceso = String(query.acceso || '').toLowerCase();
  if (acceso === 'si') filas = filas.filter((f) => f.con_acceso);
  if (acceso === 'no') filas = filas.filter((f) => !f.con_acceso);
  return filas;
};

const obtener = async (id) => {
  const fila = await base.obtener(id);
  const pendientes = tieneUsuario(fila) && (await verificacion.pendiente(fila.correo)) ? new Set([String(fila.correo).trim().toLowerCase()]) : null;
  return conAcceso(fila, pendientes);
};

const ESPERA_CORREO_MS = Math.max(0, Number(process.env.CORREO_ESPERA_MS ?? 1200));

/**
 * Lanza el envío del código y devuelve true/false si se sabe el resultado dentro de ESPERA_CORREO_MS.
 * Si el correo todavía está saliendo pasado ese tiempo, devuelve true (va en camino) y el envío sigue por detrás.
 */
async function enviarSinEsperar({ nombre, correo, codigo }) {
  const envio = verificacion
    .enviar({ nombre, correo, codigo })
    .then((r) => Boolean(r && r.enviado))
    .catch((e) => {
      console.error('[correo] No se pudo enviar el código de confirmación:', e.message);
      return false;
    });
  let reloj;
  const enCamino = new Promise((resolver) => {
    reloj = setTimeout(() => resolver(true), ESPERA_CORREO_MS);
    if (reloj.unref) reloj.unref();
  });
  try {
    return await Promise.race([envio, enCamino]);
  } finally {
    clearTimeout(reloj);
  }
}

async function crear(body, actor) {
  const datos = validarEmpleado(body);

  if (!body || !esAcceso(body.con_acceso)) {
    await exigirIdentidadLibre({ nombre: datos.nombre_completo, correo: datos.correo });
    return conAcceso(await base.crear(body));
  }

  exigirPermiso(actor, 'usuarios.crear', 'Para registrar empleados con acceso necesitas permiso para crear usuarios');
  const cargo = cargoDeAcceso(datos.cargo);
  if (!datos.correo) throw invalido('correo', 'El correo es obligatorio: es con el que el empleado inicia sesión');
  // La contraseña se valida con las mismas reglas del módulo Usuarios (el id del rol se completa abajo, cuando se sepa).
  const usuarioDatos = validarCrear({
    nombre_completo: datos.nombre_completo,
    correo: datos.correo,
    telefono: datos.telefono || '',
    contrasena: contrasenaInicial(body.contrasena),
    id_rol: 1,
    estado: datos.estado,
  });

  // El rol y la revisión de nombre/correo no dependen uno del otro: se consultan a la vez.
  const [rol] = await Promise.all([rolDeCargo(cargo), exigirIdentidadLibre({ nombre: datos.nombre_completo, correo: datos.correo })]);

  // Usuario, empleado y código de confirmación se guardan juntos: si algo falla, no queda nada. El usuario va primero para que el
  // empleado nazca ya enlazado (sin una actualización extra). El correo ya se comprobó arriba.
  // El usuario nace INACTIVO: solo se activa cuando el empleado confirma su correo con el código.
  const { fila, codigo } = await transaccion(async () => {
    const usuario = await usuarioService.crear({ ...usuarioDatos, id_rol: rol.id_rol, estado: 'INACTIVO' }, { rol, correoVerificado: true });
    const empleado = await base.crearConExtra({ ...body, cargo }, { id_usuario: usuario.id_usuario });
    const emitido = await verificacion.emitir(datos.correo);
    return { fila: { ...empleado, id_usuario: usuario.id_usuario }, codigo: emitido.codigo };
  });

  // El correo se manda DESPUÉS de guardar y SIN hacer esperar a la persona: hablar con el servidor SMTP (conexión, TLS, login,
  // adjunto) puede tardar varios segundos. Se espera el resultado solo un instante (CORREO_ESPERA_MS, 1,2 s por defecto):
  // si el correo sale (o falla) en ese tiempo, el aviso es exacto; si tarda más, se responde ya y el envío termina por detrás.
  // Si al final no sale, queda en la consola del backend y el administrador puede usar «Reenviar código».
  const enviado = await enviarSinEsperar({ nombre: fila.nombre_completo, correo: datos.correo, codigo });
  return { ...conAcceso(fila, new Set([datos.correo])), codigo_enviado: enviado };
}

/**
 * Le da acceso al sistema a un empleado que ya existe y todavía no lo tiene. Hace el mismo proceso que registrar un empleado con
 * acceso: crea su usuario (INACTIVO, con el rol de su cargo y la contraseña que define el administrador), lo enlaza al empleado y le
 * envía el código de 6 dígitos a su correo; el usuario se activa cuando lo escriba. A partir de ahí el empleado sale de la lista de
 * empleados normales y aparece en «con acceso» (y su usuario en Usuarios).
 *
 * body: { cargo (Contador | Abogado | Subadministrador), correo (opcional si el empleado ya tiene uno) }
 * El cargo del empleado pasa a ser el elegido: en un empleado con acceso, el cargo ES su rol.
 */
async function darAcceso(id, body, actor) {
  const actual = await Empleado.findById(id);
  if (!actual) throw new NotFoundError('Empleado no encontrado');
  if (tieneUsuario(actual)) throw new ConflictoError('Este empleado ya tiene acceso al sistema');
  if (actual.estado !== 'ACTIVO') throw new ConflictoError('Este empleado está inactivo: revincúlalo antes de darle acceso al sistema');
  exigirPermiso(actor, 'usuarios.crear', 'Para darle acceso al sistema a un empleado necesitas permiso para crear usuarios');

  const entrada = body || {};
  const cargo = cargoDeAcceso(entrada.cargo);
  // Se valida el empleado completo con el cargo y el correo nuevos (así las reglas de siempre se cumplen).
  const publico = await base.obtener(id);
  const datos = validarEmpleado({ ...publico, cargo, correo: entrada.correo !== undefined ? entrada.correo : publico.correo });
  if (!datos.correo) throw invalido('correo', 'El correo es obligatorio: es con el que el empleado inicia sesión');
  const usuarioDatos = validarCrear({
    nombre_completo: datos.nombre_completo,
    correo: datos.correo,
    telefono: datos.telefono || '',
    contrasena: contrasenaInicial(entrada.contrasena),
    id_rol: 1,
    estado: datos.estado,
  });

  const [rol] = await Promise.all([rolDeCargo(cargo), exigirIdentidadLibre({ nombre: datos.nombre_completo, correo: datos.correo, idEmpleado: id })]);

  // Usuario, enlace con el empleado y código de confirmación se guardan juntos: si algo falla, no queda nada a medias.
  const { usuario, codigo } = await transaccion(async () => {
    const nuevo = await usuarioService.crear({ ...usuarioDatos, id_rol: rol.id_rol, estado: 'INACTIVO' }, { rol, correoVerificado: true });
    // Solo se enlaza si sigue sin usuario: si otro administrador se le adelantó, se deshace todo.
    const enlazados = await Empleado.updateWhere({ id_empleado: id, id_usuario: null }, { id_usuario: nuevo.id_usuario, cargo: datos.cargo, correo: datos.correo });
    if (!enlazados) throw new ConflictoError('Este empleado ya tiene acceso al sistema');
    return { usuario: nuevo, codigo: (await verificacion.emitir(datos.correo)).codigo };
  });

  const enviado = await enviarSinEsperar({ nombre: datos.nombre_completo, correo: datos.correo, codigo });
  const fila = { ...publico, cargo: datos.cargo, correo: datos.correo, id_usuario: usuario.id_usuario };
  return { ...conAcceso(fila, new Set([datos.correo])), codigo_enviado: enviado };
}

async function actualizar(id, body, actor) {
  const actual = await Empleado.findById(id);
  if (!actual) throw new NotFoundError('Empleado no encontrado');
  const cambios = body || {};

  const nombre = cambios.nombre_completo !== undefined ? String(cambios.nombre_completo ?? '').trim() : actual.nombre_completo;
  const correo = cambios.correo !== undefined ? String(cambios.correo ?? '').trim().toLowerCase() : actual.correo || '';
  // Solo se revisa si cambió el nombre o el correo (así un dato viejo repetido no impide, por ejemplo, inactivar al empleado).
  const cambioIdentidad = normalizar(nombre) !== normalizar(actual.nombre_completo) || normalizar(correo) !== normalizar(actual.correo);

  if (!tieneUsuario(actual)) {
    if (cambioIdentidad) await exigirIdentidadLibre({ nombre, correo, idEmpleado: id });
    return conAcceso(await base.actualizar(id, cambios));
  }

  exigirPermiso(actor, 'usuarios.editar', 'Para editar empleados con acceso necesitas permiso para editar usuarios');
  if (!correo) throw invalido('correo', 'El correo es obligatorio: es con el que el empleado inicia sesión');
  const cargo = cambios.cargo !== undefined ? cargoDeAcceso(cambios.cargo) : null;
  const rol = cargo ? await rolDeCargo(cargo) : null;
  if (cambioIdentidad) await exigirIdentidadLibre({ nombre, correo, idEmpleado: id, idUsuario: actual.id_usuario });

  // Mientras no confirme su correo, el usuario sigue inactivo aunque el empleado esté activo: no se le pasa el estado.
  const sinConfirmar = Boolean(await verificacion.pendiente(actual.correo));
  const resultado = await transaccion(async () => {
    const empleado = await base.actualizar(id, cargo ? { ...cambios, cargo } : cambios);
    await usuarioService.actualizar(actual.id_usuario, {
      nombre_completo: empleado.nombre_completo,
      correo: empleado.correo,
      telefono: empleado.telefono || '',
      ...(sinConfirmar ? {} : { estado: empleado.estado }),
      ...(rol ? { id_rol: rol.id_rol } : {}),
    });
    return { ...empleado, id_usuario: actual.id_usuario };
  });
  // Si cambió el correo, el usuario recibió un código nuevo en ese correo (ver usuarioService.actualizar).
  return conAcceso(resultado, sinConfirmar ? new Set([String(resultado.correo || '').trim().toLowerCase()]) : null);
}

async function cambiarEstado(id, estado, actor) {
  const actual = await Empleado.findById(id);
  // Un empleado DESVINCULADO (tiene fecha de finalización: ya no labora) no se reactiva con el interruptor: se revincula con una nueva
  // fecha de ingreso. Inactivar sí es libre: es una ausencia temporal (vacaciones, licencia) y no toca ninguna fecha.
  const nuevo = estado || (actual && actual.estado === 'ACTIVO' ? 'INACTIVO' : 'ACTIVO');
  if (actual && nuevo === 'ACTIVO' && actual.fecha_finalizacion) {
    throw new ConflictoError(
      `${actual.nombre_completo} está desvinculado desde el ${String(actual.fecha_finalizacion).slice(0, 10)}: para que vuelva a trabajar usa «Revincular» (se le pide su nueva fecha de ingreso).`
    );
  }
  if (!actual || !tieneUsuario(actual)) return base.cambiarEstado(id, estado);

  exigirPermiso(actor, 'usuarios.editar', 'Para cambiar el estado de un empleado con acceso necesitas permiso para editar usuarios');
  const sinConfirmar = Boolean(await verificacion.pendiente(actual.correo));
  return transaccion(async () => {
    const r = await base.cambiarEstado(id, estado);
    // Inactivo = no puede iniciar sesión. Si aún no confirmó su correo su usuario ya está inactivo y se queda así hasta que lo confirme.
    if (!sinConfirmar) await usuarioService.actualizar(actual.id_usuario, { estado: r.estado });
    return r;
  });
}

async function eliminar(id, actor) {
  const actual = await Empleado.findById(id);
  if (!actual || !tieneUsuario(actual)) return base.eliminar(id);

  exigirPermiso(actor, 'usuarios.eliminar', 'Para eliminar un empleado con acceso necesitas permiso para eliminar usuarios');
  try {
    await transaccion(async () => {
      await base.eliminar(id); // primero el empleado (apunta al usuario) y luego el usuario
      await usuarioService.eliminar(actual.id_usuario, actor);
    });
  } catch (e) {
    if (e instanceof ConflictoError) {
      throw new ConflictoError('No se puede eliminar: el usuario de este empleado ya tiene registros asociados. Inactívalo en su lugar.');
    }
    throw e;
  }
}

/**
 * Le quita el acceso al sistema a un empleado con acceso: el empleado NO se borra, solo deja de tener usuario.
 * Se desvincula de su usuario, el usuario se elimina (desaparece de Usuarios y ya no puede iniciar sesión) y el empleado
 * pasa a la lista de empleados normales. Conserva sus datos, su estado y su fecha de ingreso.
 * Si el usuario ya tiene historial (pedidos, compras...), la base impide eliminarlo y no se cambia nada.
 */
async function quitarAcceso(id, actor) {
  const actual = await Empleado.findById(id);
  if (!actual) throw new NotFoundError('Empleado no encontrado');
  if (!tieneUsuario(actual)) throw new ConflictoError('Este empleado no tiene acceso al sistema');
  exigirPermiso(actor, 'usuarios.eliminar', 'Para quitarle el acceso a un empleado necesitas permiso para eliminar usuarios');

  try {
    await transaccion(async () => {
      // Primero se suelta el enlace (el empleado apunta al usuario) y luego se elimina el usuario.
      await Empleado.updateWhere({ id_empleado: id, id_usuario: actual.id_usuario }, { id_usuario: null });
      await usuarioService.eliminar(actual.id_usuario, actor);
    });
  } catch (e) {
    if (e instanceof ConflictoError) {
      throw new ConflictoError('No se puede quitar el acceso: el usuario de este empleado ya tiene registros asociados. Inactívalo en su lugar.');
    }
    throw e;
  }
  return conAcceso(await Empleado.findById(id));
}

/**
 * Convierte a un cliente en empleado CON acceso al sistema (Contador, Abogado o Subadministrador). Usa los datos del cliente
 * (nombre, documento, teléfono, dirección y correo) y hace el mismo proceso que registrar un empleado con acceso: crea el empleado,
 * su usuario (INACTIVO, con el rol de su cargo y la contraseña que define el administrador) y le envía el código de confirmación.
 * El cliente NO se borra ni se modifica: conserva su historial (pedidos, contratos...) y la persona queda en las dos listas.
 * Solo las personas naturales pueden ser empleados (una persona jurídica no).
 *
 * body: { cargo (Contador | Abogado | Subadministrador), correo (opcional si el cliente ya tiene uno), fecha_ingreso (opcional, hoy por defecto) }
 */
async function crearDesdeCliente(idCliente, body, actor) {
  const cliente = await Cliente.findById(idCliente);
  if (!cliente) throw new NotFoundError('Cliente no encontrado');
  exigirPermiso(actor, 'clientes.ver', 'Para convertir un cliente en empleado necesitas permiso para ver clientes');
  if (cliente.tipo_cliente !== 'NATURAL') {
    throw new ConflictoError('Solo una persona natural puede ser empleado: este cliente es una persona jurídica');
  }

  const entrada = body || {};
  const publico = await clienteService.obtener(idCliente); // trae el tipo de documento como código (CC, CE, ...)
  const datos = {
    nombre_completo: publico.nombre,
    tipo_documento: publico.tipo_documento,
    numero_documento: publico.numero_documento,
    telefono: publico.telefono,
    direccion: publico.direccion,
    correo: entrada.correo !== undefined && String(entrada.correo).trim() ? entrada.correo : publico.correo,
    cargo: entrada.cargo,
    fecha_ingreso: entrada.fecha_ingreso || hoyISO(),
    estado: 'ACTIVO',
    con_acceso: true,
    contrasena: entrada.contrasena,
  };
  return crear(datos, actor);
}

/** El administrador le reenvía el código de confirmación de correo a un empleado con acceso que todavía no lo confirmó. */
async function reenviarCodigo(id, actor) {
  const actual = await Empleado.findById(id);
  if (!actual) throw new NotFoundError('Empleado no encontrado');
  if (!tieneUsuario(actual)) throw new ConflictoError('Este empleado no tiene acceso al sistema');
  exigirPermiso(actor, 'usuarios.editar', 'Para reenviar el código de un empleado con acceso necesitas permiso para editar usuarios');
  return usuarioService.reenviarCodigo(actual.id_usuario);
}

module.exports = { ...base, CARGOS_ACCESO, listar, obtener, crear, darAcceso, actualizar, cambiarEstado, eliminar, quitarAcceso, crearDesdeCliente, reenviarCodigo };
