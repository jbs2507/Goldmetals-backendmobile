const { Errores, texto } = require('./campos');
const { hoyISO, sumarMeses } = require('../utils/fechaUtils');

const MONEDAS = ['COP', 'USD'];
const CUENTAS = ['BANCOLOMBIA', 'DAVIVIENDA'];
const METODOS_PAGO = ['TRANSFERENCIA'];
const METODOS_PAGO_PEDIDO = ['TRANSFERENCIA', 'EFECTIVO'];
const ESTADOS_PEDIDO = ['ABIERTO', 'EN_PRODUCCION', 'LISTO', 'ENTREGADO', 'ANULADO'];
const PORCENTAJE_PAGO_INICIAL = 0.9;
const MAX_DETALLES = 50;
const MAX_VALOR = 9999999999999999;
const RE_FECHA_HORA = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?$/;
const DESFASE_COLOMBIA = '-05:00'; // Colombia no cambia de hora en el año

const vacio = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
const redondear2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Número con a lo sumo `decimales` decimales; null si vino vacío; NaN si no es válido. */
function numero(valor, decimales) {
  if (vacio(valor)) return null;
  const n = Number(valor);
  if (!Number.isFinite(n)) return NaN;
  const f = 10 ** decimales;
  return Math.abs(n * f - Math.round(n * f)) < 1e-6 ? n : NaN;
}
const idPositivo = (v) => (vacio(v) ? null : /^\d+$/.test(String(v).trim()) && Number(v) > 0 ? Number(v) : NaN);

/**
 * Fecha y hora que escribe la persona (hora de Colombia): "AAAA-MM-DDTHH:mm" o solo "AAAA-MM-DD".
 * Devuelve { dia, iso } donde iso es ese instante en UTC (así se guarda en la base); null si no es válida.
 */
function fechaHora(valor) {
  const m = RE_FECHA_HORA.exec(texto(valor));
  if (!m) return null;
  const [, dia, hh = '00', mm = '00', ss = '00'] = m;
  const d = new Date(`${dia}T${hh}:${mm}:${ss}${DESFASE_COLOMBIA}`);
  if (Number.isNaN(d.getTime())) return null;
  if (new Date(`${dia}T00:00:00Z`).toISOString().slice(0, 10) !== dia) return null; // 31 de febrero, etc.
  return { dia, iso: d.toISOString() };
}

/** El mismo instante visto en hora de Colombia: "AAAA-MM-DDTHH:mm" (lo que muestra el formulario). */
const aHoraColombia = (fecha) => new Date(new Date(fecha).getTime() - 5 * 3600 * 1000).toISOString().slice(0, 16);

function validarDetalle(e, d, prefijo) {
  const campo = (n) => (prefijo ? `${prefijo}.${n}` : n);
  const x = d && typeof d === 'object' ? d : {};

  const id_insumo = idPositivo(x.id_insumo);
  if (!id_insumo) e.agregar(campo('id_insumo'), 'Selecciona el insumo');

  // El ingreso de insumo (ORO-001, POL-001...) del que sale la línea; es opcional para no romper pedidos hechos por otros medios.
  const id_movimiento = idPositivo(x.id_movimiento);
  if (Number.isNaN(id_movimiento)) e.agregar(campo('id_movimiento'), 'El ingreso del insumo no es válido');

  // El nombre del producto sale del insumo elegido: ya no se escribe. Si llega uno, se respeta (máximo 150).
  const nombre_producto = texto(x.nombre_producto ?? x.producto) || null;
  if (nombre_producto && nombre_producto.length > 150) e.agregar(campo('nombre_producto'), 'El producto admite máximo 150 caracteres');

  const detalle_producto = texto(x.detalle_producto);
  if (!detalle_producto) e.agregar(campo('detalle_producto'), 'Escribe la descripción del producto');
  else if (detalle_producto.length > 255) e.agregar(campo('detalle_producto'), 'La descripción admite máximo 255 caracteres');

  const cantidad = numero(x.cantidad, 6);
  if (cantidad === null || Number.isNaN(cantidad) || cantidad <= 0) e.agregar(campo('cantidad'), 'La cantidad debe ser un número mayor a 0 (máximo 6 decimales)');
  else if (cantidad > 999999999999) e.agregar(campo('cantidad'), 'La cantidad es demasiado grande');

  const precio = numero(x.precio_unitario, 6);
  if (precio === null || Number.isNaN(precio) || precio < 0) e.agregar(campo('precio_unitario'), 'El precio unitario no puede ser negativo (máximo 6 decimales)');
  else if (precio > 999999999999) e.agregar(campo('precio_unitario'), 'El precio unitario es demasiado grande');

  return { id_insumo, id_movimiento: id_movimiento || null, nombre_producto, detalle_producto, cantidad, precio_unitario: precio };
}

function validarPago(e, p, prefijo) {
  const campo = (n) => (prefijo ? `${prefijo}.${n}` : n);
  const x = p && typeof p === 'object' ? p : {};

  const f = fechaHora(x.fecha_pago);
  if (!f) e.agregar(campo('fecha_pago'), 'Ingresa la fecha del pago');
  else if (new Date(f.iso).getTime() > Date.now() + 5 * 60 * 1000) e.agregar(campo('fecha_pago'), 'La fecha de pago no puede ser futura');

  const valor = numero(x.valor, 2);
  if (valor === null || Number.isNaN(valor) || valor <= 0) e.agregar(campo('valor'), 'El valor del pago debe ser mayor a 0 (máximo 2 decimales)');
  else if (valor > MAX_VALOR) e.agregar(campo('valor'), 'El valor del pago es demasiado grande');

  const metodo = texto(x.metodo_pago).toUpperCase() || METODOS_PAGO[0];
  if (!METODOS_PAGO_PEDIDO.includes(metodo)) {
    e.agregar(campo('metodo_pago'), 'Selecciona el método de pago (Transferencia o Efectivo)');
  }

  const cuenta = texto(x.cuenta_bancaria).toUpperCase();
  if (metodo === 'TRANSFERENCIA' && !CUENTAS.includes(cuenta)) {
    e.agregar(campo('cuenta_bancaria'), 'Selecciona la cuenta bancaria (Bancolombia o Davivienda)');
  }

  return {
    fecha_pago: f ? f.iso : null,
    valor,
    cuenta_bancaria: metodo === 'TRANSFERENCIA' ? cuenta : null,
    metodo_pago: metodo,
  };
}

/** Valida un pedido nuevo. La fecha de entrega la calcula el servidor: un mes después de la fecha del pedido. */
function validarPedido(body = {}) {
  const e = new Errores();

  const id_cliente = idPositivo(body.id_cliente);
  if (!id_cliente) e.agregar('id_cliente', 'Selecciona el cliente');
  const id_acopio = idPositivo(body.id_acopio);
  if (!id_acopio) e.agregar('id_acopio', 'Selecciona el acopio');

  const f = fechaHora(body.fecha_pedido);
  if (!f) e.agregar('fecha_pedido', 'Ingresa la fecha del pedido');
  else {
    if (f.dia > hoyISO()) e.agregar('fecha_pedido', 'La fecha del pedido no puede ser posterior a hoy');
  }

  const moneda = texto(body.moneda).toUpperCase();
  if (!MONEDAS.includes(moneda)) e.agregar('moneda', 'La moneda debe ser COP o USD');
  let tasa_cambio = null;
  if (moneda === 'USD') {
    tasa_cambio = numero(body.tasa_cambio, 6);
    if (tasa_cambio === null || Number.isNaN(tasa_cambio) || tasa_cambio <= 0) {
      e.agregar('tasa_cambio', 'Ingresa la tasa de cambio para convertir los dólares');
      tasa_cambio = null;
    }
  }

  const valor_total = numero(body.valor_total, 2);
  if (valor_total === null || Number.isNaN(valor_total) || valor_total <= 0) e.agregar('valor_total', 'El valor total debe ser mayor a 0 (máximo 2 decimales)');
  else if (valor_total > MAX_VALOR) e.agregar('valor_total', 'El valor total es demasiado grande');

  let detalles = [];
  if (!Array.isArray(body.detalles) || body.detalles.length === 0) e.agregar('detalles', 'Agrega al menos un producto al detalle del pedido');
  else if (body.detalles.length > MAX_DETALLES) e.agregar('detalles', `Un pedido no puede tener más de ${MAX_DETALLES} productos`);
  else detalles = body.detalles.map((d, i) => validarDetalle(e, d, body.detalles.length === 1 ? '' : `detalles.${i}`));

  let pagos = [];
  if (!Array.isArray(body.pagos) || body.pagos.length === 0) e.agregar('pagos', 'Registra el pago inicial del pedido');
  else if (body.pagos.length > MAX_DETALLES) e.agregar('pagos', 'Hay demasiados pagos');
  else pagos = body.pagos.map((p, i) => validarPago(e, p, body.pagos.length === 1 ? '' : `pagos.${i}`));

  const valorPagado = redondear2(pagos.reduce((s, p) => s + (Number.isFinite(p.valor) ? p.valor : 0), 0));
  if (valor_total && Number.isFinite(valor_total) && valorPagado > valor_total) e.agregar('pagos', 'Los pagos no pueden superar el valor total del pedido');

  e.lanzar();
  return {
    id_cliente, id_acopio, moneda, tasa_cambio, valor_total,
    fecha_pedido: f.iso, dia_pedido: f.dia, fecha_entrega: sumarMeses(f.dia, 1),
    detalles, pagos, valor_pagado: valorPagado,
  };
}

/** Un pago más del pedido (el saldo pendiente): POST /pedidos/:id/pagos. */
function validarNuevoPago(body = {}) {
  const e = new Errores();
  const pago = validarPago(e, body, '');
  e.lanzar();
  return pago;
}

/** Cambio de estado hecho a mano (PATCH /pedidos/:id/estado): entregar o anular. Anular exige el motivo. */
function validarCambioEstadoPedido(body = {}) {
  const e = new Errores();
  const estado = texto(body.estado).toUpperCase();
  if (!ESTADOS_PEDIDO.includes(estado)) e.agregar('estado', 'Estado no válido');
  const motivo = texto(body.motivo);
  if (estado === 'ANULADO') {
    if (motivo.length < 5) e.agregar('motivo', 'Escribe el motivo de la anulación (mínimo 5 caracteres)');
    else if (motivo.length > 255) e.agregar('motivo', 'El motivo no puede superar 255 caracteres');
  }
  e.lanzar();
  return { estado, motivo: motivo || null };
}

module.exports = {
  validarPedido, validarNuevoPago, validarCambioEstadoPedido, ESTADOS_PEDIDO, PORCENTAJE_PAGO_INICIAL, MONEDAS, CUENTAS, METODOS_PAGO, METODOS_PAGO_PEDIDO,
  fechaHora, aHoraColombia, numero, idPositivo, redondear2, vacio,
};
