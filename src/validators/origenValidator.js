const { Errores, texto, validarEstado } = require('./campos');

/** Nombre de una mina o un acopio: entre 3 y `max` caracteres, con al menos una letra y sin espacios de más. */
function nombreDe(e, valor, max, etiqueta) {
  const nombre = texto(valor).replace(/\s+/g, ' ');
  if (nombre.length < 3) e.agregar('nombre', `Escribe el nombre ${etiqueta} (mínimo 3 caracteres)`);
  else if (nombre.length > max) e.agregar('nombre', `El nombre no puede superar ${max} caracteres`);
  else if (!/\p{L}/u.test(nombre)) e.agregar('nombre', 'El nombre debe tener al menos una letra');
  return nombre;
}

function opcional(e, valor, campo, max, etiqueta) {
  const t = texto(valor).replace(/\s+/g, ' ');
  if (t && t.length > max) e.agregar(campo, `${etiqueta} no puede superar ${max} caracteres`);
  return t || null;
}

/** Valida una mina completa (al editar, el service mezcla lo guardado con lo nuevo). */
function validarMina(body = {}) {
  const e = new Errores();
  const nombre = nombreDe(e, body.nombre, 150, 'de la mina');
  const departamento = opcional(e, body.departamento, 'departamento', 80, 'El departamento');
  const municipio = opcional(e, body.municipio, 'municipio', 80, 'El municipio');
  const estado = body.estado === undefined || body.estado === null ? 'ACTIVO' : body.estado;
  validarEstado(e, estado);
  e.lanzar();
  return { nombre, departamento, municipio, estado };
}

/** Valida un acopio completo: pertenece a una mina (que se comprueba en el service). */
function validarAcopio(body = {}) {
  const e = new Errores();
  const nombre = nombreDe(e, body.nombre, 120, 'del acopio');
  const idMina = Number(body.id_mina);
  if (!Number.isInteger(idMina) || idMina <= 0) e.agregar('id_mina', 'Selecciona la mina del acopio');
  const direccion = opcional(e, body.direccion, 'direccion', 255, 'La dirección');
  const estado = body.estado === undefined || body.estado === null ? 'ACTIVO' : body.estado;
  validarEstado(e, estado);
  e.lanzar();
  return { nombre, id_mina: idMina, direccion, estado };
}

/**
 * Acopios que se registran junto con la mina nueva: lista de nombres (texto) o de { nombre, direccion }.
 * Devuelve [{ nombre, direccion }] sin repetidos; lanza 400 si alguno no es válido.
 */
function validarAcopiosNuevos(valor) {
  if (valor === undefined || valor === null) return [];
  const e = new Errores();
  if (!Array.isArray(valor)) {
    e.agregar('acopios', 'Los acopios deben ser una lista');
    e.lanzar();
  }
  if (valor.length > 30) e.agregar('acopios', 'Se pueden registrar máximo 30 acopios a la vez');
  const vistos = new Set();
  const lista = [];
  for (const item of valor) {
    const crudo = typeof item === 'string' ? { nombre: item } : item || {};
    const nombre = nombreDe(e, crudo.nombre, 120, 'del acopio');
    const direccion = opcional(e, crudo.direccion, 'acopios', 255, 'La dirección');
    const llave = nombre.toLowerCase();
    if (nombre && vistos.has(llave)) e.agregar('acopios', `El acopio «${nombre}» está repetido`);
    vistos.add(llave);
    lista.push({ nombre, direccion });
  }
  e.lanzar();
  return lista;
}

module.exports = { validarMina, validarAcopio, validarAcopiosNuevos };
