const { Errores, texto, validarEstado } = require('./campos');

const vacio = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

/** Número con a lo sumo `decimales` decimales; null si vino vacío; NaN si no es un número válido. */
function numero(valor, decimales) {
  if (vacio(valor)) return null;
  const n = Number(valor);
  if (!Number.isFinite(n)) return NaN;
  const f = 10 ** decimales;
  return Math.abs(n * f - Math.round(n * f)) < 1e-6 ? n : NaN;
}

/**
 * Valida una ley completa (al editar, el service mezcla lo guardado con lo nuevo).
 *  - nombre: entre 2 y 50 caracteres, con al menos una letra o un número (ej. "24k").
 *  - precio_unitario: obligatorio, mayor a 0 (máximo 6 decimales). Es el precio por gramo en pesos (COP).
 */
function validarLey(body = {}) {
  const e = new Errores();

  const nombre = texto(body.nombre).replace(/\s+/g, ' ');
  if (nombre.length < 2) e.agregar('nombre', 'Escribe el nombre de la ley (mínimo 2 caracteres), por ejemplo 24k');
  else if (nombre.length > 50) e.agregar('nombre', 'El nombre no puede superar 50 caracteres');
  else if (!/[\p{L}\d]/u.test(nombre)) e.agregar('nombre', 'El nombre debe tener al menos una letra o un número');

  let precio = numero(body.precio_unitario, 6);
  if (precio === null) {
    e.agregar('precio_unitario', 'Ingresa el precio unitario de la ley');
  } else if (Number.isNaN(precio) || precio <= 0) {
    e.agregar('precio_unitario', 'El precio unitario debe ser un número mayor a 0 (máximo 6 decimales)');
    precio = null;
  } else if (precio > 1e12) {
    e.agregar('precio_unitario', 'El precio unitario es demasiado grande');
    precio = null;
  }

  const estado = body.estado === undefined || body.estado === null ? 'ACTIVO' : body.estado;
  validarEstado(e, estado);

  e.lanzar();
  return { nombre, precio_unitario: precio, estado };
}

module.exports = { validarLey };
