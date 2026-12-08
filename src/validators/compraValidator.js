const { Errores, texto } = require('./campos');
const { hoyISO } = require('../utils/fechaUtils');

const MONEDAS = ['COP', 'USD'];
const ESTADOS_COMPRA = ['REGISTRADA', 'APROBADA', 'ANULADA']; // REGISTRADA solo existe en compras antiguas
const ESTADOS_ELEGIBLES = ['APROBADA', 'ANULADA']; // los únicos que se pueden pedir (ya no se vuelve a REGISTRADA)
const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DETALLES = 50;

const vacio = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
const redondear2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Número con a lo sumo `decimales` decimales; null si vino vacío; NaN si no es un número válido. */
function numero(valor, decimales) {
  if (vacio(valor)) return null;
  const n = Number(valor);
  if (!Number.isFinite(n)) return NaN;
  const f = 10 ** decimales;
  return Math.abs(n * f - Math.round(n * f)) < 1e-6 ? n : NaN;
}

const idPositivo = (v) => (vacio(v) ? null : /^\d+$/.test(String(v).trim()) && Number(v) > 0 ? Number(v) : NaN);

function fechaValida(valor) {
  const t = texto(valor);
  if (!RE_FECHA.test(t)) return null;
  const d = new Date(`${t}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === t ? t : null;
}

/** Una línea de la compra (oro, polimetálico...). El valor de la línea lo calcula el servidor: peso × precio + regalías. */
function validarDetalle(e, d, prefijo) {
  const campo = (n) => (prefijo ? `${prefijo}.${n}` : n);
  const x = d && typeof d === 'object' ? d : {};

  const peso = numero(x.peso, 6);
  if (peso === null) e.agregar(campo('peso'), 'Ingresa el peso');
  else if (Number.isNaN(peso) || peso <= 0) e.agregar(campo('peso'), 'El peso debe ser un número mayor a 0 (máximo 6 decimales)');
  else if (peso > 1e9) e.agregar(campo('peso'), 'El peso es demasiado grande');

  const ley = numero(x.ley, 6);
  if (Number.isNaN(ley) || (ley !== null && (ley < 0 || ley > 100))) e.agregar(campo('ley'), 'La ley debe estar entre 0 y 100 (máximo 6 decimales)');

  const precio = numero(x.precio_unitario, 6);
  if (Number.isNaN(precio) || (precio !== null && precio < 0)) e.agregar(campo('precio_unitario'), 'El precio unitario no puede ser negativo (máximo 6 decimales)');

  const regalias = numero(x.valor_regalias, 2);
  if (Number.isNaN(regalias) || (regalias !== null && regalias < 0)) e.agregar(campo('valor_regalias'), 'El valor de regalías no puede ser negativo (máximo 2 decimales)');

  const id_insumo = idPositivo(x.id_insumo);
  if (Number.isNaN(id_insumo)) e.agregar(campo('id_insumo'), 'Insumo no válido');
  const id_mina = idPositivo(x.id_mina);
  if (Number.isNaN(id_mina)) e.agregar(campo('id_mina'), 'Mina no válida');
  // Ley del oro elegida del módulo Leyes (24k, 22k...): opcional en la API, la web la exige.
  const id_ley = idPositivo(x.id_ley);
  if (Number.isNaN(id_ley)) e.agregar(campo('id_ley'), 'Ley no válida');

  const pesoOk = peso !== null && !Number.isNaN(peso);
  const precioOk = precio !== null && !Number.isNaN(precio);
  const regaliasOk = regalias !== null && !Number.isNaN(regalias);
  let valor_total = null;
  if (pesoOk && precioOk) valor_total = redondear2(peso * precio + (regaliasOk ? regalias : 0));
  else if (regaliasOk) valor_total = redondear2(regalias);

  return { id_insumo, id_mina, id_ley, peso, ley, precio_unitario: precio, valor_regalias: regalias, valor_total };
}

/**
 * Valida el cuerpo de una compra (crear o editar; las dos reciben todos los datos).
 *  - fechaOriginal: al editar, la fecha que ya tenía (la regla "no posterior a hoy" solo se revisa si la cambian).
 */
function validarCompra(body = {}, { creacion = true, fechaOriginal = null } = {}) {
  const e = new Errores();

  const fecha = fechaValida(body.fecha_compra);
  if (!fecha) e.agregar('fecha_compra', 'Ingresa la fecha de la compra (AAAA-MM-DD)');
  else if (creacion || fecha !== fechaOriginal) {
    // Igual que el formulario de la web: se admite hoy o una fecha anterior, nunca una futura.
    if (fecha > hoyISO()) e.agregar('fecha_compra', 'La fecha de compra no puede ser posterior a hoy');
  }

  const id_proveedor = idPositivo(body.id_proveedor);
  if (!id_proveedor) e.agregar('id_proveedor', 'Selecciona el proveedor');
  const id_acopio = idPositivo(body.id_acopio);
  if (!id_acopio) e.agregar('id_acopio', 'Selecciona el acopio');

  // Departamento donde se hizo la compra (opcional; si no se indica, se muestra el de la mina del acopio).
  const departamento = texto(body.departamento).replace(/\s+/g, ' ');
  if (departamento.length > 80) e.agregar('departamento', 'El departamento no puede superar 80 caracteres');

  const moneda = texto(body.moneda).toUpperCase();
  if (!MONEDAS.includes(moneda)) e.agregar('moneda', 'La moneda debe ser COP o USD');

  // En dólares la tasa de cambio es obligatoria; en pesos no se guarda.
  let tasa_cambio = null;
  if (moneda === 'USD') {
    tasa_cambio = numero(body.tasa_cambio, 6);
    if (tasa_cambio === null || Number.isNaN(tasa_cambio) || tasa_cambio <= 0) {
      e.agregar('tasa_cambio', 'Ingresa la tasa de cambio para convertir los dólares');
      tasa_cambio = null;
    }
  }

  const estado = vacio(body.estado) ? null : texto(body.estado).toUpperCase();
  if (estado !== null && !ESTADOS_ELEGIBLES.includes(estado)) e.agregar('estado', 'Estado no válido');
  else if (creacion && estado === 'ANULADA') e.agregar('estado', 'Una compra nueva no puede nacer anulada');

  let detalles = [];
  if (!Array.isArray(body.detalles) || body.detalles.length === 0) {
    e.agregar('detalles', 'La compra necesita al menos un detalle (insumo, peso...)');
  } else if (body.detalles.length > MAX_DETALLES) {
    e.agregar('detalles', `Una compra no puede tener más de ${MAX_DETALLES} detalles`);
  } else {
    detalles = body.detalles.map((d, i) => validarDetalle(e, d, body.detalles.length === 1 ? '' : `detalles.${i}`));
  }

  const motivo = texto(body.motivo);
  e.lanzar();

  const conTotal = detalles.filter((d) => d.valor_total !== null);
  const valor_total = conTotal.length ? redondear2(conTotal.reduce((s, d) => s + d.valor_total, 0)) : null;
  return { fecha_compra: fecha, id_proveedor, id_acopio, departamento: departamento || null, moneda, tasa_cambio, estado, detalles, valor_total, motivo };
}

/** Cambio de estado: PATCH /compras/:id/estado. Anular exige el motivo. */
function validarCambioEstadoCompra(body = {}) {
  const e = new Errores();
  const estado = texto(body.estado).toUpperCase();
  if (!ESTADOS_ELEGIBLES.includes(estado)) e.agregar('estado', 'El estado debe ser APROBADA o ANULADA');
  const motivo = texto(body.motivo);
  if (estado === 'ANULADA') {
    if (motivo.length < 5) e.agregar('motivo', 'Escribe el motivo de la anulación (mínimo 5 caracteres)');
    else if (motivo.length > 255) e.agregar('motivo', 'El motivo no puede superar 255 caracteres');
  }
  e.lanzar();
  return { estado, motivo: motivo || null };
}

module.exports = { validarCompra, validarCambioEstadoCompra, ESTADOS_COMPRA, MONEDAS };
