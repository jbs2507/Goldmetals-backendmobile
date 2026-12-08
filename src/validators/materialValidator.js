const { Errores, texto } = require('./campos');
const { hoyISO } = require('../utils/fechaUtils');

const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const vacio = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
const idPositivo = (v) => (vacio(v) ? null : /^\d+$/.test(String(v).trim()) && Number(v) > 0 ? Number(v) : NaN);

function fechaValida(valor) {
  const t = texto(valor);
  if (!RE_FECHA.test(t)) return null;
  const d = new Date(`${t}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === t ? t : null;
}

/**
 * Ingreso manual de un material polimetálico (crear y editar reciben todos los datos).
 * La cantidad va siempre en gramos por tonelada (g/t). La compra asociada es opcional (si el material vino de una compra).
 */
function validarMaterial(body = {}) {
  const e = new Errores();

  const nombre = texto(body.nombre).replace(/\s+/g, ' ');
  if (nombre.length < 3) e.agregar('nombre', 'El nombre debe tener al menos 3 caracteres');
  else if (nombre.length > 120) e.agregar('nombre', 'El nombre no puede superar 120 caracteres');

  let cantidad = null;
  if (vacio(body.cantidad)) e.agregar('cantidad', 'Ingresa la cantidad');
  else {
    cantidad = Number(body.cantidad);
    const f = 1e6;
    if (!Number.isFinite(cantidad) || cantidad <= 0 || Math.abs(cantidad * f - Math.round(cantidad * f)) > 1e-6) {
      e.agregar('cantidad', 'La cantidad debe ser un número mayor a 0 (máximo 6 decimales)');
      cantidad = null;
    } else if (cantidad > 1e9) {
      e.agregar('cantidad', 'La cantidad es demasiado grande');
      cantidad = null;
    }
  }

  const id_mina = idPositivo(body.id_mina);
  if (!id_mina) e.agregar('id_mina', 'La mina de origen es obligatoria');
  const id_acopio = idPositivo(body.id_acopio);
  if (!id_acopio) e.agregar('id_acopio', 'El acopio es obligatorio');

  const fecha = fechaValida(body.fecha_ingreso);
  if (!fecha) e.agregar('fecha_ingreso', 'La fecha de ingreso es obligatoria (AAAA-MM-DD)');
  else if (fecha > hoyISO()) e.agregar('fecha_ingreso', 'La fecha de ingreso no puede ser posterior a hoy');

  const id_compra = idPositivo(body.id_compra);
  if (Number.isNaN(id_compra)) e.agregar('id_compra', 'Compra no válida');

  e.lanzar();
  return { nombre, cantidad, id_mina, id_acopio, fecha_ingreso: fecha, id_compra: id_compra || null };
}

/** Anular un ingreso: el motivo es obligatorio. */
function validarAnulacion(body = {}) {
  const e = new Errores();
  const motivo = texto(body.motivo);
  if (motivo.length < 5) e.agregar('motivo', 'Escribe el motivo de la anulación (mínimo 5 caracteres)');
  else if (motivo.length > 255) e.agregar('motivo', 'El motivo no puede superar 255 caracteres');
  e.lanzar();
  return { motivo };
}

module.exports = { validarMaterial, validarAnulacion };
