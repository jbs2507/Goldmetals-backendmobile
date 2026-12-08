const Pedido = require('../models/Pedido');
const DetallePedido = require('../models/DetallePedido');
const Abono = require('../models/Abono');
const HistorialPedido = require('../models/HistorialPedido');
const OrdenProduccion = require('../models/OrdenProduccion');
const HistorialProduccion = require('../models/HistorialProduccion');
const Cliente = require('../models/Cliente');
const Venta = require('../models/Venta');
const Mina = require('../models/Mina');
const Insumo = require('../models/Insumo');
const MovimientoInventario = require('../models/MovimientoInventario');
const inventarioService = require('./inventarioService');
const { codigoIngreso } = require('../utils/codigoIngreso');
const { codigoAbono } = require('../utils/codigoAbono');
const documentoService = require('./documentoService');
const { cacheAcopios, cacheInsumos } = require('./catalogosCache');
const { validarPedido, validarCambioEstadoPedido, aHoraColombia, redondear2, PORCENTAJE_PAGO_INICIAL } = require('../validators/pedidoValidator');
const { UNIDAD_POR_TIPO } = require('../validators/insumoValidator');
const { transaccion } = require('../config/db');
const { hoyISO } = require('../utils/fechaUtils');
const { en } = require('../models/criterios');
const { ValidationError, NotFoundError, ConflictoError } = require('../errors');

/**
 * Pedidos: encabezado (pedidos) + productos (detalles_pedido) + abonos (abonos; el inicial del 90 % nace con el pedido) + rastro de estados (historial_pedido).
 * Al registrar un pedido se crea SOLA una orden de producción PENDIENTE por cada producto (ver produccionService).
 * El estado avanza así: ABIERTO -> EN_PRODUCCION -> LISTO los mueve Producción; ENTREGADO lo marca la persona (solo si está LISTO);
 * ANULADO se puede en cualquier momento antes de entregar y anula las órdenes que aún no terminaron.
 */

const invalido = (campo, mensaje) => new ValidationError('Hay datos inválidos', [{ campo, mensaje }]);
const aNumero = (v) => (v === null || v === undefined ? null : Number(v));
const diaDe = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10)); // columnas DATE / hora 00:00 UTC
const diaHistorial = (v) => hoyISO(v instanceof Date ? v : new Date(v)); // día según la hora de Colombia
const PRODUCTOS = { ORO_LINGOTE: 'Oro en lingotes', ARENAS_POLIMETALICAS: 'Arenas polimetálicas' };
const productoDe = (insumo) => (insumo.tipo_insumo === 'ORO' ? 'ORO_LINGOTE' : 'ARENAS_POLIMETALICAS');

const agrupar = (filas, campo) => {
  const mapa = new Map();
  for (const f of filas) mapa.set(f[campo], [...(mapa.get(f[campo]) || []), f]);
  return mapa;
};

function aPublico(p, ctx) {
  const acopio = ctx.acopios.get(p.id_acopio) || {};
  const mina = ctx.minas.get(acopio.id_mina) || {};
  const detalles = (ctx.detalles.get(p.id_pedido) || []).map((d) => {
    const insumo = ctx.insumos.get(d.id_insumo) || {};
    const orden = ctx.ordenes.get(d.id_detalle_pedido);
    const ingreso = d.id_movimiento ? ctx.movimientos.get(d.id_movimiento) : null;
    return {
      id_detalle_pedido: d.id_detalle_pedido,
      id_insumo: d.id_insumo,
      // Ingreso de insumo del que sale la línea: su código (ORO-001 / POL-001) y la cantidad que tiene registrada.
      id_movimiento: d.id_movimiento ?? null,
      codigo_insumo: d.id_movimiento ? codigoIngreso(insumo.tipo_insumo, d.id_movimiento) : null,
      cantidad_insumo: ingreso ? aNumero(ingreso.cantidad) : null,
      insumo: insumo.nombre || null,
      tipo_insumo: insumo.tipo_insumo || null,
      unidad_medida: UNIDAD_POR_TIPO[insumo.tipo_insumo] || insumo.unidad_medida || null,
      producto: d.nombre_producto || insumo.nombre || PRODUCTOS[d.producto] || d.producto,
      detalle_producto: d.detalle_producto || '',
      cantidad: aNumero(d.cantidad),
      precio_unitario: aNumero(d.precio_unitario),
      valor_total: redondear2(Number(d.cantidad) * Number(d.precio_unitario)), // la base lo calcula igual (columna generada)
      id_orden_produccion: orden ? orden.id_orden_produccion : null,
      estado_produccion: orden ? orden.estado : null,
    };
  });
  // Los abonos (90 % inicial y saldo) se manejan en el módulo Abonos; aquí solo se muestran como resumen.
  const abonos = (ctx.abonos.get(p.id_pedido) || [])
    .map((g) => {
      const documentos = ctx.documentos.get(String(g.id_pago)) || [];
      return {
        id_abono: g.id_pago,
        codigo: codigoAbono(g.id_pago),
        tipo_abono: g.tipo_abono,
        fecha_abono: aHoraColombia(g.fecha_pago),
        valor: aNumero(g.valor),
        metodo_pago: g.metodo_pago || 'TRANSFERENCIA',
        cuenta_bancaria: g.cuenta_bancaria || null,
        estado: g.estado,
        comprobante: documentos.find((x) => x.tipo === 'COMPROBANTE_PAGO') || null,
      };
    })
    .sort((a, b) => a.id_abono - b.id_abono);
  const certificadoEntrega = (ctx.documentosPedido.get(String(p.id_pedido)) || []).find((x) => x.tipo === 'CERTIFICADO_ENTREGA') || null;
  const historial = (ctx.historial.get(p.id_pedido) || []).map((h) => ({ estado: h.estado, fecha: diaHistorial(h.fecha), motivo: h.motivo || '' }));
  const anulacion = [...historial].reverse().find((h) => h.estado === 'ANULADO');
  const valorTotal = aNumero(p.valor_total);
  const valorPagado = aNumero(p.valor_pagado);
  return {
    id_pedido: p.id_pedido,
    id_cliente: p.id_cliente,
    cliente: (ctx.clientes.get(p.id_cliente) || {}).nombre || '',
    id_acopio: p.id_acopio,
    acopio: acopio.nombre || '',
    id_mina: acopio.id_mina ?? null,
    mina: mina.nombre || '',
    fecha_pedido: aHoraColombia(p.fecha_pedido),
    fecha_entrega: diaDe(p.fecha_entrega),
    fecha_estado: historial.length ? historial[historial.length - 1].fecha : diaHistorial(p.fecha_pedido),
    estado: p.estado,
    motivo_anulacion: p.estado === 'ANULADO' && anulacion ? anulacion.motivo : null,
    moneda: p.moneda,
    tasa_cambio: aNumero(p.tasa_cambio),
    valor_total: valorTotal,
    valor_pagado: valorPagado,
    saldo_pendiente: redondear2(valorTotal - valorPagado),
    // Pedido anulado con dinero recibido: lo que hay que devolver al cliente (el sistema no mueve dinero; sirve para que el administrador lo gestione).
    devolucion_pendiente: p.estado === 'ANULADO' ? redondear2(valorPagado) : 0,
    porcentaje_pago_inicial: aNumero(p.porcentaje_pago_inicial),
    detalles,
    abonos,
    certificado_entrega: certificadoEntrega,
    historial,
  };
}

/** Pedidos (todos, o solo uno) con todo lo que la pantalla necesita, en UNA tanda de consultas en paralelo. */
async function cargar(id = null) {
  const donde = id === null ? undefined : { id_pedido: id };
  const [pedidos, detalles, abonos, historial, ordenes, clientes, acopios, minas, insumos, documentos, documentosPedido, movimientos] = await Promise.all([
    Pedido.findAll(donde),
    DetallePedido.findAll(donde),
    Abono.findAll(donde),
    HistorialPedido.findAll(donde),
    OrdenProduccion.findAll(),
    Cliente.findAll(),
    cacheAcopios.obtener(),
    Mina.findAll(),
    cacheInsumos.obtener(),
    documentoService.mapaPorDueno('abono'),
    documentoService.mapaPorDueno('pedido'),
    MovimientoInventario.findAll({ tipo_movimiento: en(inventarioService.ENTRADAS) }), // solo se consulta la cantidad de los ingresos (entradas)
  ]);
  const ctx = {
    detalles: agrupar(detalles, 'id_pedido'),
    abonos: agrupar(abonos, 'id_pedido'),
    historial: agrupar(historial, 'id_pedido'),
    ordenes: new Map(ordenes.map((o) => [o.id_detalle_pedido, o])),
    clientes: new Map(clientes.map((c) => [c.id_cliente, c])),
    acopios: new Map(acopios.map((a) => [a.id_acopio, a])),
    minas: new Map(minas.map((m) => [m.id_mina, m])),
    insumos: new Map(insumos.map((i) => [i.id_insumo, i])),
    movimientos: new Map(movimientos.map((m) => [m.id_movimiento, m])),
    documentos,
    documentosPedido,
  };
  return pedidos.map((p) => aPublico(p, ctx));
}

const listar = () => cargar();

async function obtener(id) {
  const [fila] = await cargar(id);
  if (!fila) throw new NotFoundError('Pedido no encontrado');
  return fila;
}

/** Insumos desde la caché; si falta uno (recién creado en Insumos), se consulta. */
async function insumoPorId(id) {
  const delCache = (await cacheInsumos.obtener()).find((i) => i.id_insumo === id);
  return delCache || Insumo.findById(id);
}

/** El cliente, el acopio y los insumos tienen que existir y estar activos. */
async function exigirReferencias(datos) {
  const idsInsumos = [...new Set(datos.detalles.map((d) => d.id_insumo))];
  const [cliente, acopios, insumosLeidos, minas] = await Promise.all([
    Cliente.findById(datos.id_cliente),
    cacheAcopios.obtener(),
    Promise.all(idsInsumos.map(insumoPorId)),
    Mina.findAll(), // tabla pequeña: viaja en la misma tanda y sirve para armar la respuesta sin volver a la base
  ]);
  const acopio = acopios.find((a) => a.id_acopio === datos.id_acopio);
  if (!cliente) throw invalido('id_cliente', 'El cliente no existe');
  if (cliente.estado !== 'ACTIVO') throw invalido('id_cliente', 'El cliente está inactivo');
  if (!acopio) throw invalido('id_acopio', 'El acopio no existe');
  if (acopio.estado !== 'ACTIVO') throw invalido('id_acopio', 'El acopio está inactivo');
  const minaDelAcopio = minas.find((m) => m.id_mina === acopio.id_mina);
  if (minaDelAcopio && minaDelAcopio.estado !== 'ACTIVO') throw invalido('id_acopio', 'La mina de ese acopio está inactiva');
  const insumos = new Map();
  idsInsumos.forEach((id, i) => {
    if (!insumosLeidos[i]) throw invalido('id_insumo', 'El insumo no existe');
    if (insumosLeidos[i].estado !== 'ACTIVO') throw invalido('id_insumo', `El insumo "${insumosLeidos[i].nombre}" está inactivo`);
    insumos.set(id, insumosLeidos[i]);
  });
  const ingresos = await exigirIngresos(datos.detalles, insumos);
  return { insumos, cliente, acopio, minas, ingresos };
}

/**
 * Si una línea trae el ingreso de insumo (ORO-001, POL-001...): tiene que existir, ser una entrada vigente de ese mismo insumo,
 * no estar ya en otro pedido (que no esté anulado) y la cantidad pedida no puede pasar de la que tiene registrada.
 */
async function exigirIngresos(detalles, insumos) {
  const ids = [...new Set(detalles.map((d) => d.id_movimiento).filter(Boolean))];
  const ingresos = new Map();
  if (!ids.length) return ingresos;
  // Solo las líneas que ya usan esos ingresos (antes se leían TODOS los detalles y TODOS los pedidos), y de sus pedidos, los anulados.
  const [leidos, usados] = await Promise.all([
    Promise.all(ids.map((id) => inventarioService.obtener(id))),
    DetallePedido.findAll({ id_movimiento: en(ids) }),
  ]);
  const pedidosUsados = [...new Set(usados.map((u) => u.id_pedido))];
  const anulados = new Set(
    pedidosUsados.length ? (await Pedido.findAll({ id_pedido: en(pedidosUsados), estado: 'ANULADO' })).map((p) => p.id_pedido) : []
  );
  ids.forEach((id, i) => {
    const ing = leidos[i];
    if (!ing || ing.sentido !== 'ENTRADA') throw invalido('id_movimiento', 'El ingreso del insumo no existe');
    const codigo = codigoIngreso(ing.tipo_insumo, ing.id_movimiento);
    if (ing.estado !== 'VIGENTE') throw invalido('id_movimiento', `El ingreso ${codigo} está anulado`);
    if (usados.some((u) => u.id_movimiento === id && !anulados.has(u.id_pedido))) throw invalido('id_movimiento', `El ingreso ${codigo} ya está en otro pedido`);
    ingresos.set(id, ing);
  });
  for (const d of detalles) {
    if (!d.id_movimiento) continue;
    const ing = ingresos.get(d.id_movimiento);
    const codigo = codigoIngreso(ing.tipo_insumo, ing.id_movimiento);
    if (ing.id_insumo !== d.id_insumo) throw invalido('id_movimiento', `El ingreso ${codigo} no corresponde al insumo elegido`);
    if (Number(d.cantidad) > Number(ing.cantidad) + 1e-9) throw invalido('cantidad', `La cantidad no puede superar la registrada en ${codigo} (${ing.cantidad} ${ing.unidad_medida})`);
  }
  return ingresos;
}

async function crear(body, actor) {
  const datos = validarPedido(body);
  const { insumos, cliente, acopio, minas, ingresos } = await exigirReferencias(datos);
  const id_usuario = actor ? actor.id_usuario : null;
  const ahora = new Date().toISOString();

  const { pedido: creado, lineas, abonosCreados, rastro, ordenes } = await transaccion(async () => {
    const pedido = await Pedido.create({
      id_cliente: datos.id_cliente,
      id_acopio: datos.id_acopio,
      id_usuario,
      fecha_pedido: datos.fecha_pedido,
      fecha_entrega: datos.fecha_entrega,
      estado: 'ABIERTO',
      moneda: datos.moneda,
      tasa_cambio: datos.tasa_cambio,
      valor_total: datos.valor_total,
      valor_pagado: datos.valor_pagado,
      porcentaje_pago_inicial: PORCENTAJE_PAGO_INICIAL,
    });
    const lineas = await DetallePedido.createMany(
      datos.detalles.map((d) => ({
        id_pedido: pedido.id_pedido,
        id_insumo: d.id_insumo,
        id_movimiento: d.id_movimiento,
        producto: productoDe(insumos.get(d.id_insumo)),
        // Con ingreso, el producto se identifica por su código (ORO-001 / POL-001), igual que en Insumos; sin él, por el nombre del insumo.
        nombre_producto: d.nombre_producto || (d.id_movimiento ? codigoIngreso(insumos.get(d.id_insumo).tipo_insumo, d.id_movimiento) : insumos.get(d.id_insumo).nombre),
        detalle_producto: d.detalle_producto,
        cantidad: d.cantidad,
        precio_unitario: d.precio_unitario,
      })),
    );
    // El pedido nace con su pago inicial (el 90 %): se guarda como abono INICIAL; el saldo se abona después desde el módulo Abonos.
    const abonosCreados = await Abono.createMany(
      datos.pagos.map((p) => ({ id_pedido: pedido.id_pedido, id_usuario, tipo_abono: 'INICIAL', fecha_pago: p.fecha_pago, valor: p.valor, metodo_pago: p.metodo_pago, cuenta_bancaria: p.cuenta_bancaria, estado: 'VIGENTE' })),
    );
    const rastro = await HistorialPedido.create({ id_pedido: pedido.id_pedido, estado: 'ABIERTO', motivo: null, id_usuario, fecha: ahora });
    // Producción nace del pedido: una orden PENDIENTE por cada producto.
    const ordenes = await OrdenProduccion.createMany(
      lineas.map((l) => ({ id_detalle_pedido: l.id_detalle_pedido, estado: 'PENDIENTE', fecha_inicio: hoyISO(), fecha_entrega_estimada: datos.fecha_entrega })),
    );
    await HistorialProduccion.createMany(
      ordenes.map((o) => ({ id_orden_produccion: o.id_orden_produccion, estado: 'PENDIENTE', motivo: null, id_usuario, fecha: ahora })),
    );
    return { pedido, lineas, abonosCreados, rastro, ordenes };
  });

  // La respuesta se arma con lo que ya se tiene: volver a leer pedidos, órdenes, clientes y documentos completos
  // (11 consultas a la base remota) era lo que hacía que guardar tardara varios segundos.
  return aPublico(creado, {
    detalles: new Map([[creado.id_pedido, lineas]]),
    abonos: new Map([[creado.id_pedido, abonosCreados]]),
    historial: new Map([[creado.id_pedido, [rastro]]]),
    ordenes: new Map(ordenes.map((o) => [o.id_detalle_pedido, o])),
    clientes: new Map([[cliente.id_cliente, cliente]]),
    acopios: new Map([[acopio.id_acopio, acopio]]),
    minas: new Map(minas.map((m) => [m.id_mina, m])),
    insumos,
    movimientos: new Map([...ingresos].map(([id, ing]) => [id, ing])),
    documentos: new Map(), // un pedido nuevo todavía no tiene comprobantes ni certificados
    documentosPedido: new Map(),
  });
}

/** Entregar (solo desde LISTO) o anular. Los pasos a EN_PRODUCCION y LISTO los da Producción sola. */
async function cambiarEstado(id, body, actor) {
  const { estado, motivo } = validarCambioEstadoPedido(body);
  const actual = await Pedido.findById(id);
  if (!actual) throw new NotFoundError('Pedido no encontrado');
  if (actual.estado === estado) return obtener(id);
  if (actual.estado === 'ANULADO') throw new ConflictoError('Un pedido anulado no se puede modificar');
  if (actual.estado === 'ENTREGADO') throw new ConflictoError('Un pedido entregado no se puede modificar');
  if (estado === 'ENTREGADO' && actual.estado !== 'LISTO') {
    throw new ConflictoError('Solo un pedido LISTO se puede entregar: antes Producción debe finalizar todas sus órdenes');
  }
  if (estado !== 'ENTREGADO' && estado !== 'ANULADO') {
    throw new ConflictoError('El pedido pasa a EN PRODUCCIÓN y a LISTO solo, a medida que avanza Producción');
  }
  // Solo se entrega cuando el saldo (el 10 % restante) ya se abonó desde el módulo Abonos.
  if (estado === 'ENTREGADO') {
    const { saldo_pendiente } = await obtener(id);
    if (saldo_pendiente > 0) {
      throw new ConflictoError('Para entregar el pedido primero hay que abonar el 10 % restante desde el módulo Abonos');
    }
  }

  if (estado === 'ANULADO') {
    const ventas = await Venta.findAll({ id_pedido: id });
    if (ventas.some((v) => v.estado !== 'ANULADA')) {
      throw new ConflictoError('El pedido tiene ventas registradas: primero anula esas ventas');
    }
  }

  const id_usuario = actor ? actor.id_usuario : null;
  const ahora = new Date().toISOString();
  await transaccion(async () => {
    await Pedido.update(id, { estado, row_version: (Number(actual.row_version) || 1) + 1, fecha_actualizacion: ahora });
    await HistorialPedido.create({ id_pedido: id, estado, motivo, id_usuario, fecha: ahora });
    if (estado === 'ANULADO') {
      // Las órdenes que no han terminado se anulan con el pedido; las finalizadas conservan lo que ya entró al inventario.
      const detalles = await DetallePedido.findAll({ id_pedido: id });
      const pendientes = detalles.length
        ? await OrdenProduccion.findAll({ id_detalle_pedido: en(detalles.map((d) => d.id_detalle_pedido)), estado: en(['PENDIENTE', 'EN_PROCESO']) })
        : [];
      // Lo que Producción ya entregó al inventario para este pedido deja de estar atado a él: pasa al material libre y se puede vender directo.
      await MovimientoInventario.updateWhere({ id_pedido: id, tipo_movimiento: 'ENTRADA_PRODUCCION', estado: 'VIGENTE' }, { id_pedido: null });
      for (const o of pendientes) {
        await OrdenProduccion.update(o.id_orden_produccion, { estado: 'ANULADA' });
        await HistorialProduccion.create({ id_orden_produccion: o.id_orden_produccion, estado: 'ANULADA', motivo: `Pedido anulado: ${motivo}`.slice(0, 255), id_usuario, fecha: ahora });
      }
    }
  });
  return obtener(id);
}

module.exports = { listar, obtener, crear, cambiarEstado };
