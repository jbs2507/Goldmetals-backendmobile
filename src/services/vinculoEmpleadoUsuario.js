const Empleado = require('../models/Empleado');
const Usuario = require('../models/Usuario');
const { conflictoIdentidad } = require('../utils/identidadUtils');
const { ValidationError } = require('../errors');

// Cargos que dan acceso al sistema: son también los nombres de los roles que se asignan al usuario del empleado.
const CARGOS_ACCESO = ['Contador', 'Abogado', 'Subadministrador'];

const invalido = (campo, mensaje) => new ValidationError('Hay datos inválidos', [{ campo, mensaje }]);

/**
 * Valida que nombre y correo no choquen con ningún otro usuario ni empleado (ver identidadUtils).
 * idEmpleado / idUsuario: la persona que se está editando (se excluye de la comparación, junto con su pareja enlazada).
 */
async function exigirIdentidadLibre({ nombre, correo, idEmpleado = null, idUsuario = null }) {
  if (!String(correo || '').trim()) return; // sin correo no hay nada que comparar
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

/** El empleado enlazado a un usuario (o null si el usuario no pertenece a ningún empleado). */
async function empleadoDeUsuario(idUsuario) {
  if (idUsuario === null || idUsuario === undefined) return null;
  return Empleado.findOne({ id_usuario: idUsuario });
}

/**
 * Antes de cambiar un usuario: si pertenece a un empleado y cambia su nombre o correo, comprueba que no choquen con otra persona.
 * (Es el mismo control que se hace al editar desde Empleados.)
 */
async function exigirIdentidadDeUsuario(idUsuario, actual, cambios) {
  const empleado = await empleadoDeUsuario(idUsuario);
  if (!empleado) return;
  const nombre = cambios.nombre_completo !== undefined ? cambios.nombre_completo : actual.nombre_completo;
  const correo = cambios.correo !== undefined ? cambios.correo : actual.correo;
  if (nombre === actual.nombre_completo && correo === actual.correo) return;
  await exigirIdentidadLibre({ nombre, correo, idEmpleado: empleado.id_empleado, idUsuario });
}

/**
 * Pasa al empleado lo que cambió en su usuario (nombre, correo, teléfono, estado y, si el rol es uno de los cargos de
 * acceso, el cargo). Si el usuario no pertenece a ningún empleado no hace nada.
 * cambios: { nombre_completo?, correo?, telefono?, estado?, rol? (nombre del rol nuevo) }
 */
async function sincronizarEmpleadoDesdeUsuario(idUsuario, cambios = {}) {
  const empleado = await empleadoDeUsuario(idUsuario);
  if (!empleado) return null;

  const campos = {};
  if (cambios.nombre_completo !== undefined) campos.nombre_completo = cambios.nombre_completo;
  if (cambios.correo !== undefined) campos.correo = cambios.correo || null;
  if (cambios.telefono !== undefined) campos.telefono = cambios.telefono || null;
  if (cambios.estado !== undefined) {
    campos.estado = cambios.estado;
    if (cambios.estado === 'ACTIVO') campos.fecha_finalizacion = null; // un empleado activo no tiene fecha de finalización
  }
  if (cambios.rol) {
    const cargo = CARGOS_ACCESO.find((c) => c.toLowerCase() === String(cambios.rol).trim().toLowerCase());
    if (cargo) campos.cargo = cargo;
  }
  if (!Object.keys(campos).length) return empleado;
  return Empleado.update(empleado.id_empleado, campos);
}

module.exports = {
  CARGOS_ACCESO, exigirIdentidadLibre, empleadoDeUsuario, exigirIdentidadDeUsuario, sincronizarEmpleadoDesdeUsuario,
};
