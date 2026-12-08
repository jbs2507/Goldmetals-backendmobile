const Rol = require('../models/Rol');
const UsuarioRol = require('../models/UsuarioRol');
const RolPermiso = require('../models/RolPermiso');
const RolDatoSensible = require('../models/RolDatoSensible');
const { ci, ne } = require('../models/criterios');
const { transaccion } = require('../config/db');
const cacheContexto = require('../utils/cacheContexto');
const permisoService = require('./permisoService');
const { NotFoundError, DuplicadoError, ForbiddenError, ConflictoError } = require('../errors');

async function aPublico(rol) {
  const [permisos, cantidad] = await Promise.all([
    permisoService.permisosGuardados(rol),
    UsuarioRol.count({ id_rol: rol.id_rol }),
  ]);
  return { ...rol, permisos, cantidad_usuarios: cantidad };
}

async function buscar(id) {
  const rol = await Rol.findById(id);
  if (!rol) throw new NotFoundError('Rol no encontrado');
  return rol;
}

async function exigirNombreLibre(nombre, idExcluido = null) {
  const filtro = { nombre: ci(nombre) };
  if (idExcluido !== null) filtro.id_rol = ne(idExcluido);
  if (await Rol.findOne(filtro)) throw new DuplicadoError('Ya existe un rol con ese nombre');
}

/** Los roles de sistema (Administrador) están protegidos. */
function exigirNoSistema(rol, accion) {
  if (rol.sistema) throw new ForbiddenError(`El rol ${rol.nombre} no se puede ${accion}`);
}

async function listar() {
  // 3 consultas en total, sin importar cuántos roles haya (antes eran 3 por rol).
  const [roles, vinculos] = await Promise.all([Rol.findAll(), UsuarioRol.findAll()]);
  const permisos = await permisoService.permisosDeRoles(roles);
  const cantidad = new Map();
  for (const v of vinculos) cantidad.set(v.id_rol, (cantidad.get(v.id_rol) || 0) + 1);
  return roles.map((r) => ({ ...r, permisos: permisos.get(r.id_rol) || [], cantidad_usuarios: cantidad.get(r.id_rol) || 0 }));
}

async function obtener(id) {
  // El rol, sus permisos y su cantidad de usuarios se piden a la vez (una sola vuelta a la base).
  const filas = Promise.all([RolPermiso.findAll({ id_rol: id }), RolDatoSensible.findAll({ id_rol: id })]);
  filas.catch(() => {}); // si el rol no existe o es de sistema, nadie la espera: que no quede un error suelto
  const [rol, cantidad] = await Promise.all([buscar(id), UsuarioRol.count({ id_rol: id })]);
  const permisos = await permisoService.permisosGuardados(rol, filas);
  return { ...rol, permisos, cantidad_usuarios: cantidad };
}
const catalogo = () => permisoService.catalogo();

async function crear({ nombre, descripcion, permisos = [] }) {
  await exigirNombreLibre(nombre);
  await permisoService.validarPermisos(permisos); // se valida antes de crear nada
  const rol = await transaccion(async () => {
    const nuevo = await Rol.create({ nombre, descripcion: descripcion || '', sistema: false, estado: 'ACTIVO' });
    await permisoService.reemplazarPermisos(nuevo.id_rol, permisos, { nuevo: true });
    return nuevo;
  });
  return aPublico(rol);
}

async function actualizar(id, datos) {
  const rol = await buscar(id);
  exigirNoSistema(rol, 'modificar');
  if (datos.nombre !== undefined) await exigirNombreLibre(datos.nombre, id);
  if (datos.permisos !== undefined) await permisoService.validarPermisos(datos.permisos);

  const campos = {};
  if (datos.nombre !== undefined) campos.nombre = datos.nombre;
  if (datos.descripcion !== undefined) campos.descripcion = datos.descripcion;

  const actualizado = await transaccion(async () => {
    const resultado = Object.keys(campos).length ? await Rol.update(id, campos) : rol;
    if (datos.permisos !== undefined) await permisoService.reemplazarPermisos(id, datos.permisos);
    return resultado;
  });
  return aPublico(actualizado);
}

/** Activa o inactiva un rol. Sin estado explícito, alterna (como la web). */
async function cambiarEstado(id, estado) {
  const rol = await buscar(id);
  exigirNoSistema(rol, 'inactivar');
  const nuevo = estado || (rol.estado === 'ACTIVO' ? 'INACTIVO' : 'ACTIVO');
  await Rol.update(id, { estado: nuevo });
  cacheContexto.limpiar(); // un rol inactivado deja sin acceso a sus usuarios de inmediato
  return { id_rol: id, estado: nuevo };
}

async function eliminar(id) {
  const rol = await buscar(id);
  exigirNoSistema(rol, 'eliminar');
  const enUso = await UsuarioRol.count({ id_rol: id });
  if (enUso > 0) {
    throw new ConflictoError(`No se puede eliminar: el rol tiene ${enUso} usuario(s) asignado(s). Cámbiales el rol primero.`);
  }
  await transaccion(async () => {
    await permisoService.borrarPermisos(id);
    await Rol.remove(id);
  });
  cacheContexto.limpiar();
}

module.exports = { listar, obtener, catalogo, crear, actualizar, cambiarEstado, eliminar };
