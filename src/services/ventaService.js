const Venta = require('../models/Venta');
const HistorialVenta = require('../models/HistorialVenta');
const MovimientoInventario = require('../models/MovimientoInventario');
const Cliente = require('../models/Cliente');
const Pedido = require('../models/Pedido');
const DetallePedido = require('../models/DetallePedido');
const Mina = require('../models/Mina');
const documentoService = require('./documentoService');
const inventarioService = require('./inventarioService');
const { cacheAcopios, cacheInsumos } = require('./catalogosCache');
const { validarVenta, validarCambioEstadoVenta } = require('../validators/ventaValidator');
const { UNIDAD_POR_TIPO } = require('../validators/insumoValidator');
const { transaccion, bloquear } = require('../config/db');
const { hoyISO } = require('../utils/fechaUtils');
const { ValidationError, NotFoundError, ConflictoError } = require('../errors');

/**
 * Ventas: directa de ORO, o de un PEDIDO (oro o arenas). Al registrarla, el material SALE del inventario del acopio (movimiento
 * SALIDA_VENTA) y no se puede vender más de lo que hay. Si se anula, esa salida queda ANULADA y las existencias se recuperan.
 * La venta de pedido exige que el pedido esté LISTO o ENTREGADO y pagado al 100 %, toma de él el cliente y el acopio, y no puede
 * superar lo que queda del pedido (cantidad pedida - lo ya vendido en ventas no anuladas).
 * Estados: REGISTRADA -> DESPACHADA -> ENTREGADA (solo hacia adelante); se anula desde REGISTRADA o DESPACHADA, con motivo.
 */

const invalido = (campo, mensaje) => new ValidationError('Hay datos inválidos', [{ campo, mensaje }]);
const ORDEN = ['REGISTRADA', 'DESPACHADA', 'ENTREGADA'];

const aNumero = (v) => (v === null || v === undefined ? null : Number(v));
const diaDe = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10)); // columna DATE
const diaHistorial = (v) => hoyISO(v instanceof Date ? v : new Date(v)); // día según la hora de Colombia
const redondear6 = (n) => Math.round(n * 1e6) / 1e6;
const TIPO_INSUMO_DE = { ORO_LINGOTE: 'ORO', ARENAS_POLIMETALICAS: 'POLIMETALICO' };
const NOMBRE_MATERIAL = { ORO_LINGOTE: 'oro', ARENAS_POLIMETALICAS: 'arenas polimetálicas' };

function aPublico(v, ctx) {
  const acopio = ctx.acopios.get(v.id_acopio) || {};
  const historial = (ctx.historial.get(v.id_venta) || []).map((h) => ({ estado: h.estado, fecha: diaHistorial(h.fecha), motivo: h.motivo || '' }));
  const anulacion = [...historial].reverse().find((h) => h.estado === 'ANULADA');
  const cantidad = aNumero(v.cantidad);
  const precio = aNumero(v.precio);
  return {
    id_venta: v.id_venta,
    origen: v.origen,
    id_pedido: v.id_pedido ?? null,
    id_cliente: v.id_cliente,
    cliente: (ctx.clientes.get(v.id_cliente) || {}).nombre || '',
    id_acopio: v.id_acopio,
    acopio: acopio.nombre || '',
    id_mina: acopio.id_mina ?? null,
    mina: acopio.id_mina ? (ctx.minas.get(acopio.id_mina) || {}).nombre || '' : '',
    id_insumo: v.id_insumo,
    insumo: (ctx.insumos.get(v.id_insumo) || {}).nombre || '',
    tipo_material: v.tipo_material,
    cantidad,
    ley: aNumero(v.ley),
    precio, // valor total de la venta
    precio_unitario: cantidad > 0 && precio !== null ? redondear6(precio / cantidad) : null,
    moneda: v.moneda,
    tasa_cambio: aNumero(v.tasa_cambio),
    fecha_venta: diaDe(v.fecha_venta),
    estado: v.estado,
    motivo_anulacion: v.estado === 'ANULADA' && anulacion ? anulacion.motivo : null,
    pais_destino: v.pais_destino,
    direccion_puerto: v.direccion_puerto,
    contacto_entrega_nombre: v.contacto_entrega_nombre,
    contacto_entrega_telefono: v.contacto_entrega_telefono,
    encargado_transporte: v.encargado_transporte || '',
    placa_vehiculo: v.placa_vehiculo || '',
    pago_completo: v.pago_completo,
    produccion_lista: v.produccion_lista,
    historial,
    documentos: ctx.documentos.get(String(v.id_venta)) || [],
  };
}

const agrupar = (filas) => {
  const mapa = new Map();
  for (const f of filas) mapa.set(f.id_venta, [...(mapa.get(f.id_venta) || []), f]);
  return mapa;
};

/** Ventas (todas, o solo una) con todo lo que la pantalla necesita, en UNA tanda de consultas en paralelo. */
async function cargar(id = null) {
  const donde = id === null ? undefined : { id_venta: id };
  const [ventas, historial, clientes, acopios, minas, insumos, documentos] = await Promise.all([
    Venta.findAll(donde),
    HistorialVenta.findAll(donde),
    Cliente.findAll(),
    cacheAcopios.obtener(),
    Mina.findAll(),
    cacheInsumos.obtener(),
    documentoService.mapaPorDueno('venta'),
  ]);
  const ctx = {
    historial: agrupar(historial),
    clientes: new Map(clientes.map((c) => [c.id_cliente, c])),
    acopios: new Map(acopios.map((a) => [a.id_acopio, a])),
    minas: new Map(minas.map((m) => [m.id_mina, m])),
    insumos: new Map(insumos.map((i) => [i.id_insumo, i])),
    documentos,
  };
  return ventas.map((v) => aPublico(v, ctx));
}

const listar = () => cargar();

async function obtener(id) {
  const [fila] = await cargar(id);
  if (!fila) throw new NotFoundError('Venta no encontrada');
  return fila;
}

/** El insumo de la venta directa: el oro (debe existir: lo crea la primera compra). */
async function buscarOro() {
  const todos = await cacheInsumos.obtener();
  const activos = todos.filter((i) => i.tipo_insumo === 'ORO' && i.estado === 'ACTIVO');
  const oro = activos.find((i) => String(i.nombre).trim().toLowerCase() === 'oro') || activos[0];
  if (!oro) throw invalido('cantidad', 'Todavía no hay oro en el inventario: entra con las compras aprobadas');
  return oro;
}

/** El cliente y el acopio existen y están activos (salvo que ya fueran los de la venta). Solo para la venta directa. */
async function exigirReferencias(datos, actual = null) {
  const [cliente, acopios, oro] = await Promise.all([Cliente.findById(datos.id_cliente), cacheAcopios.obtener(), buscarOro()]);
  const acopio = acopios.find((a) => a.id_acopio === datos.id_acopio);
  if (!cliente) throw invalido('id_cliente', 'El cliente no existe');
  if (cliente.estado !== 'ACTIVO' && !(actual && actual.id_cliente === datos.id_cliente)) throw invalido('id_cliente', 'El cliente está inactivo');
  if (!acopio) throw invalido('id_acopio', 'El acopio no existe');
  if (acopio.estado !== 'ACTIVO' && !(actual && actual.id_acopio === datos.id_acopio)) throw invalido('id_acopio', 'El acopio está inactivo');
  return { cliente, acopio, oro };
}

/**
 * De dónde sale la venta: devuelve el cliente, el acopio, el insumo y (si es de pedido) el pedido.
 *  - DIRECTA: oro, con el cliente y el acopio que se eligieron.
 *  - PEDIDO: el cliente y el acopio son los del pedido; el insumo, el de las líneas del pedido de ese material.
 *    Al crear, el pedido debe estar LISTO o ENTREGADO y pagado al 100 %. Siempre: no se vende más de lo que queda del pedido.
 */
async function resolverOrigen(datos, actual = null) {
  if (datos.origen === 'DIRECTA') {
    const { acopio, oro } = await exigirReferencias(datos, actual);
    return { id_cliente: datos.id_cliente, acopio, insumo: oro, id_pedido: null };
  }

  const id_pedido = actual ? actual.id_pedido : datos.id_pedido;
  const pedido = await Pedido.findById(id_pedido);
  if (!pedido) throw invalido('id_pedido', 'El pedido no existe');
  if (!actual) {
    if (!['LISTO', 'ENTREGADO'].includes(pedido.estado)) {
      throw new ConflictoError('Solo se vende de un pedido LISTO o ENTREGADO: antes Producción debe finalizar todas sus órdenes');
    }
    if (!(Number(pedido.valor_pagado) >= Number(pedido.valor_total))) {
      const saldo = Math.round((Number(pedido.valor_total) - Number(pedido.valor_pagado)) * 100) / 100;
      throw new ConflictoError(`El pedido aún no está pagado al 100 %: faltan ${saldo} ${pedido.moneda}. Registra el abono del saldo en Abonos`);
    }
  }

  const [detalles, insumos, acopios, ventas] = await Promise.all([
    DetallePedido.findAll({ id_pedido }),
    cacheInsumos.obtener(),
    cacheAcopios.obtener(),
    Venta.findAll({ id_pedido }),
  ]);
  const insumoDe = new Map(insumos.map((i) => [i.id_insumo, i]));
  const lineas = detalles.filter((d) => (insumoDe.get(d.id_insumo) || {}).tipo_insumo === TIPO_INSUMO_DE[datos.tipo_material]);
  if (!lineas.length) throw invalido('tipo_material', `El pedido no trae ${NOMBRE_MATERIAL[datos.tipo_material]}`);

  const unidad = UNIDAD_POR_TIPO[TIPO_INSUMO_DE[datos.tipo_material]];
  const pedida = lineas.reduce((s, d) => s + Number(d.cantidad), 0);
  const vendida = ventas
    .filter((v) => v.estado !== 'ANULADA' && v.tipo_material === datos.tipo_material && !(actual && v.id_venta === actual.id_venta))
    .reduce((s, v) => s + Number(v.cantidad), 0);
  const restante = redondear6(pedida - vendida);
  if (datos.cantidad > restante + 1e-9) {
    throw new ConflictoError(`No puedes vender más de lo que queda del pedido: quedan ${restante} ${unidad} de ${NOMBRE_MATERIAL[datos.tipo_material]}`);
  }

  const acopio = acopios.find((a) => a.id_acopio === pedido.id_acopio);
  if (!acopio) throw invalido('id_acopio', 'El acopio del pedido no existe');
  return { id_cliente: pedido.id_cliente, acopio, insumo: insumoDe.get(lineas[0].id_insumo), id_pedido };
}

/**
 * No se puede vender más de lo que hay. La venta de un PEDIDO sale del material producido para ese pedido; la venta directa,
 * del que no pertenece a ningún pedido (el de las compras). Al editar, lo que ya salía con esta venta cuenta como disponible.
 */
async function exigirExistencias(insumo, acopio, cantidad, actual = null, id_pedido = null) {
  let disponible = await inventarioService.existencias(insumo.id_insumo, acopio.id_acopio, id_pedido);
  if (actual && actual.id_acopio === acopio.id_acopio && actual.id_insumo === insumo.id_insumo) disponible += Number(actual.cantidad);
  if (cantidad > disponible + 1e-9) {
    const redondeado = Math.round(disponible * 1e6) / 1e6;
    const unidad = UNIDAD_POR_TIPO[insumo.tipo_insumo] || '';
    const donde = id_pedido ? `producido para el pedido PED-${String(id_pedido).padStart(3, '0')}` : `de ${acopio.nombre} (sin contar el de los pedidos)`;
    throw new ConflictoError(`Inventario insuficiente: hay ${redondeado} ${unidad} de ${String(insumo.nombre).toLowerCase()} ${donde} y la venta pide ${cantidad} ${unidad}`);
  }
}

const camposVenta = (datos, origen) => ({
  id_cliente: origen.id_cliente,
  id_acopio: origen.acopio.id_acopio,
  id_insumo: origen.insumo.id_insumo,
  tipo_material: datos.tipo_material,
  cantidad: datos.cantidad,
  ley: datos.tipo_material === 'ARENAS_POLIMETALICAS' ? datos.ley : null,
  precio: datos.precio,
  moneda: datos.moneda,
  tasa_cambio: datos.tasa_cambio,
  fecha_venta: datos.fecha_venta,
  pais_destino: datos.pais_destino,
  direccion_puerto: datos.direccion_puerto,
  contacto_entrega_nombre: datos.contacto_entrega_nombre,
  contacto_entrega_telefono: datos.contacto_entrega_telefono,
  encargado_transporte: datos.encargado_transporte,
  placa_vehiculo: datos.placa_vehiculo,
});

const historial = (id_venta, estado, motivo, actor) =>
  HistorialVenta.create({ id_venta, estado, motivo: motivo || null, id_usuario: actor ? actor.id_usuario : null, fecha: new Date().toISOString() });

async function crear(body, actor) {
  const datos = validarVenta(body, { creacion: true });
  const origen = await resolverOrigen(datos);
  // El cliente y la mina (para armar la respuesta al final) se piden en la misma tanda que las existencias: no suman un viaje más.
  const [, cliente, mina] = await Promise.all([
    exigirExistencias(origen.insumo, origen.acopio, datos.cantidad, null, origen.id_pedido),
    Cliente.findById(origen.id_cliente),
    origen.acopio.id_mina ? Mina.findById(origen.acopio.id_mina) : null,
  ]);

  const { venta, rastro } = await transaccion(async () => {
    // Se bloquea el oro de ese acopio y se vuelve a comprobar dentro de la transacción: si dos ventas llegan a la vez, la segunda espera y ve lo que dejó la primera.
    await bloquear(`inventario:${origen.insumo.id_insumo}:${origen.acopio.id_acopio}`);
    await exigirExistencias(origen.insumo, origen.acopio, datos.cantidad, null, origen.id_pedido);
    // Al registrarse, el pago y la producción ya están completos: la directa no pasa por pedido, y la de pedido exige que esté LISTO y pagado.
    const venta = await Venta.create({
      ...camposVenta(datos, origen),
      origen: datos.origen,
      id_pedido: origen.id_pedido,
      id_usuario: actor ? actor.id_usuario : null,
      estado: 'REGISTRADA',
      pago_completo: true,
      produccion_lista: true,
    });
    const rastro = await historial(venta.id_venta, 'REGISTRADA', null, actor);
    await MovimientoInventario.create({
      id_acopio: origen.acopio.id_acopio,
      id_insumo: origen.insumo.id_insumo,
      id_mina: origen.acopio.id_mina ?? null,
      id_usuario: actor ? actor.id_usuario : null,
      tipo_movimiento: 'SALIDA_VENTA',
      fecha_movimiento: new Date().toISOString(),
      cantidad: datos.cantidad,
      id_venta: venta.id_venta,
      id_pedido: origen.id_pedido,
      estado: 'VIGENTE',
    });
    return { venta, rastro };
  });

  // La respuesta se arma con lo que ya se tiene: antes se volvían a leer todas las ventas, clientes y documentos de la base remota.
  return aPublico(venta, {
    historial: new Map([[venta.id_venta, [rastro]]]),
    clientes: new Map(cliente ? [[cliente.id_cliente, cliente]] : []),
    acopios: new Map([[origen.acopio.id_acopio, origen.acopio]]),
    minas: new Map(mina ? [[mina.id_mina, mina]] : []),
    insumos: new Map([[origen.insumo.id_insumo, origen.insumo]]),
    documentos: new Map(), // una venta nueva todavía no tiene documentos
  });
}

function exigirTransicion(desde, hasta) {
  if (desde === hasta) return;
  if (desde === 'ANULADA') throw new ConflictoError('Una venta anulada ya no se puede modificar');
  if (hasta === 'ANULADA') {
    if (desde === 'ENTREGADA') throw new ConflictoError('Una venta entregada no se puede anular');
    return;
  }
  if (ORDEN.indexOf(hasta) < ORDEN.indexOf(desde)) throw invalido('estado', `La venta no puede volver de ${desde} a ${hasta}`);
}

async function actualizar(id, body, actor) {
  const actual = await Venta.findById(id);
  if (!actual) throw new NotFoundError('Venta no encontrada');
  if (actual.estado === 'ANULADA' || actual.estado === 'ENTREGADA') throw new ConflictoError('Una venta entregada o anulada ya no se edita');

  // El origen y el pedido de una venta no cambian.
  const datos = validarVenta({ ...body, origen: actual.origen, id_pedido: actual.id_pedido }, { creacion: false, fechaOriginal: diaDe(actual.fecha_venta) });
  const estado = datos.estado || actual.estado;
  if (estado === 'ANULADA') throw invalido('estado', 'Para anular una venta usa la opción Anular (pide el motivo)');
  exigirTransicion(actual.estado, estado);
  const origen = await resolverOrigen(datos, actual);
  await exigirExistencias(origen.insumo, origen.acopio, datos.cantidad, actual, origen.id_pedido);

  await transaccion(async () => {
    await bloquear(`inventario:${origen.insumo.id_insumo}:${origen.acopio.id_acopio}`);
    await exigirExistencias(origen.insumo, origen.acopio, datos.cantidad, actual, origen.id_pedido);
    await Venta.update(id, { ...camposVenta(datos, origen), estado, fecha_actualizacion: new Date().toISOString() });
    // La salida del inventario sigue a la venta (acopio, insumo, cantidad...).
    await MovimientoInventario.updateWhere(
      { id_venta: id, tipo_movimiento: 'SALIDA_VENTA', estado: 'VIGENTE' },
      { id_acopio: origen.acopio.id_acopio, id_insumo: origen.insumo.id_insumo, id_mina: origen.acopio.id_mina ?? null, cantidad: datos.cantidad },
    );
    if (estado !== actual.estado) await historial(id, estado, null, actor);
  });
  return obtener(id);
}

async function cambiarEstado(id, body, actor) {
  const { estado, motivo } = validarCambioEstadoVenta(body);
  const actual = await Venta.findById(id);
  if (!actual) throw new NotFoundError('Venta no encontrada');
  if (actual.estado === estado) return obtener(id);
  exigirTransicion(actual.estado, estado);

  await transaccion(async () => {
    await Venta.update(id, { estado, fecha_actualizacion: new Date().toISOString() });
    await historial(id, estado, motivo, actor);
    // Al anular, el oro vuelve al inventario (la salida queda ANULADA con su motivo).
    if (estado === 'ANULADA') {
      await MovimientoInventario.updateWhere({ id_venta: id, estado: 'VIGENTE' }, { estado: 'ANULADO', motivo_anulacion: motivo });
    }
  });
  return obtener(id);
}

module.exports = { listar, obtener, crear, actualizar, cambiarEstado };
