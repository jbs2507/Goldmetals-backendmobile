const { Errores, texto, validarNombre, validarCorreo, validarTelefono, validarEstado } = require('./campos');
const { validarDocumento } = require('./documentoValidator');
const { hoyISO } = require('../utils/fechaUtils');

const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** ¿Es una fecha real del calendario? ("2026-02-30" no lo es.) */
function fechaValida(iso) {
  if (!RE_FECHA.test(iso)) return false;
  const [a, m, d] = iso.split('-').map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
}

/** Las columnas DATE de Postgres pueden llegar como "YYYY-MM-DD" o como Date: se deja siempre el texto. */
const comoFecha = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : texto(v));

function validarEmpleado(body = {}) {
  const e = new Errores();

  const nombre = validarNombre(e, body.nombre_completo);
  const doc = validarDocumento(e, { tipo: body.tipo_documento, numero: body.numero_documento, obligatorio: false });
  const telefono = validarTelefono(e, body.telefono);

  const cargo = texto(body.cargo);
  if (cargo.length > 100) e.agregar('cargo', 'El cargo no puede superar 100 caracteres');
  const direccion = texto(body.direccion);
  if (direccion.length > 255) e.agregar('direccion', 'La dirección no puede superar 255 caracteres');
  const correo = texto(body.correo) ? validarCorreo(e, body.correo) : '';

  const ingreso = comoFecha(body.fecha_ingreso);
  if (!ingreso) e.agregar('fecha_ingreso', 'Escribe la fecha de ingreso (AAAA-MM-DD)');
  else if (!fechaValida(ingreso)) e.agregar('fecha_ingreso', 'La fecha de ingreso no es válida (usa AAAA-MM-DD)');
  else if (ingreso > hoyISO()) e.agregar('fecha_ingreso', 'La fecha de ingreso no puede ser posterior a hoy');

  const fin = comoFecha(body.fecha_finalizacion);
  if (fin) {
    if (!fechaValida(fin)) e.agregar('fecha_finalizacion', 'La fecha de finalización no es válida (usa AAAA-MM-DD)');
    else if (fin > hoyISO()) e.agregar('fecha_finalizacion', 'La fecha de finalización no puede ser posterior a hoy');
    else if (fechaValida(ingreso) && fin < ingreso) e.agregar('fecha_finalizacion', 'No puede ser anterior a la fecha de ingreso');
  }

  const estado = body.estado === undefined || body.estado === null ? 'ACTIVO' : body.estado;
  validarEstado(e, estado);
  if (estado === 'ACTIVO' && fin) e.agregar('fecha_finalizacion', 'Un empleado activo no puede tener fecha de finalización (inactívalo primero)');

  e.lanzar();
  return {
    nombre_completo: nombre,
    ...doc,
    telefono: telefono || null,
    cargo: cargo || null,
    direccion: direccion || null,
    correo: correo || null,
    fecha_ingreso: ingreso,
    fecha_finalizacion: fin || null,
    estado,
  };
}

module.exports = { validarEmpleado, fechaValida };
