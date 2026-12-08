const { Errores, texto, validarEstado } = require('./campos');

/** Crear (completo) o actualizar (parcial) un rol. */
function validarRol(body = {}, { parcial = false } = {}) {
  const e = new Errores();
  const datos = {};

  if (!parcial || body.nombre !== undefined) {
    const nombre = texto(body.nombre);
    if (nombre.length < 3) e.agregar('nombre', 'El nombre debe tener al menos 3 caracteres');
    else if (nombre.length > 80) e.agregar('nombre', 'El nombre no puede superar 80 caracteres');
    datos.nombre = nombre;
  }

  if (body.descripcion !== undefined) {
    const d = texto(body.descripcion);
    if (d.length > 255) e.agregar('descripcion', 'La descripción no puede superar 255 caracteres');
    datos.descripcion = d;
  }

  if (body.permisos !== undefined) {
    if (!Array.isArray(body.permisos) || body.permisos.some((p) => typeof p !== 'string' || !p.trim())) {
      e.agregar('permisos', 'Los permisos deben ser una lista de textos, por ejemplo "compras.ver"');
    } else {
      datos.permisos = body.permisos.map((p) => p.trim());
    }
  }

  if (parcial && !Object.keys(datos).length && !e.lista.length) e.agregar('body', 'No hay datos para actualizar');
  e.lanzar();
  return datos;
}

/** El estado es opcional: si no llega, el service alterna ACTIVO/INACTIVO (como en la web). */
function validarCambioEstado(body = {}) {
  const e = new Errores();
  if (body.estado !== undefined) validarEstado(e, body.estado);
  e.lanzar();
  return { estado: body.estado };
}

module.exports = { validarRol, validarCambioEstado };
