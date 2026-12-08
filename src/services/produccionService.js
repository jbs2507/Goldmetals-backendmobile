const OrdenProduccion = require('../models/OrdenProduccion');
const RegistroProduccion = require('../models/RegistroProduccion');
const HistorialProduccion = require('../models/HistorialProduccion');
const DetallePedido = require('../models/DetallePedido');
const Pedido = require('../models/Pedido');
const HistorialPedido = require('../models/HistorialPedido');
const MovimientoInventario = require('../models/MovimientoInventario');
const Cliente = require('../models/Cliente');
const Empleado = require('../models/Empleado');
const Mina = require('../models/Mina');
const Insumo = require('../models/Insumo');
const { cacheAcopios, cacheInsumos } = require('./catalogosCache');
const { validarCambioEstadoProduccion } = require('../validators/produccionValidator');
const { UNIDAD_POR_TIPO } = require('../validators/insumoValidator');
const { transaccion, bloquear } = require('../config/db');
const env = require('../config/env');
const inventarioService = require('./inventarioService');
const mailer = require('../utils/mailer');
const Usuario = require('../models/Usuario');
const UsuarioRol = require('../models/UsuarioRol');
const Rol = require('../models/Rol');
const { ci, en, ne } = require('../models/criterios');
const { rolAdmin } = require('../config/auth');
const { correoProduccion } = require('../utils/plantillasCorreo');
const { hoyISO } = require('../utils/fechaUtils');
const { ValidationError, NotFoundError, ConflictoError } = require('../errors');

/**
 * Producción: una orden por cada producto de un pedido (se crean solas al registrar el pedido, en PENDIENTE).
 *   PENDIENTE -> EN_PROCESO -> FINALIZADA, o ANULADA mientras no esté finalizada.
 * Al pasar a EN_PROCESO se elige el empleado encargado: ese empleado queda ocupado (no puede estar a cargo de otra producción en proceso)
 * y vuelve a estar disponible cuando la orden se finaliza o se anula.
 * Al FINALIZAR una orden:
 *   1) queda el registro de lo producido (registros_produccion),
 *   2) el producto entra al inventario del acopio del pedido (movimientos_inventario: ENTRADA_PRODUCCION),
 *   3) si todas las órdenes del pedido están finalizadas, el pedido pasa solo a LISTO (y a EN_PRODUCCION cuando arranca la primera).
 */

const invalido = (campo, mensaje) => new ValidationError('Hay datos inválidos', [{ campo, mensaje }]);
const aNumero = (v) => (v === null || v === undefined ? null : Number(v));
const diaDe = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const diaHistorial = (v) => hoyISO(v instanceof Date ? v : new Date(v));
const redondear2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

const agrupar = (filas, campo) => {
  const mapa = new Map();
  for (const f of filas) mapa.set(f[campo], [...(mapa.get(f[campo]) || []), f]);
  return mapa;
};

function aPublico(o, ctx) {
  const detalle = ctx.detalles.get(o.id_detalle_pedido) || {};
  const pedido = ctx.pedidos.get(detalle.id_pedido) || {};
  const acopio = ctx.acopios.get(pedido.id_acopio) || {};
  const insumo = ctx.insumos.get(detalle.id_insumo) || {};
  const registros = (ctx.registros.get(o.id_orden_produccion) || []).map((r) => ({
    id_registro: r.id_registro,
    fecha_produccion: diaDe(r.fecha_produccion),
    cantidad_producida: aNumero(r.cantidad_producida),
    id_empleado: r.id_empleado ?? null,
    empleado: r.id_empleado ? (ctx.empleados.get(r.id_empleado) || {}).nombre_completo || '' : '',
  }));
  const historial = (ctx.historial.get(o.id_orden_produccion) || []).map((h) => ({ estado: h.estado, fecha: diaHistorial(h.fecha), motivo: h.motivo || '' }));
  const anulacion = [...historial].reverse().find((h) => h.estado === 'ANULADA');
  return {
    id_orden_produccion: o.id_orden_produccion,
    id_detalle_pedido: o.id_detalle_pedido,
    id_pedido: detalle.id_pedido ?? null,
    estado_pedido: pedido.estado || null,
    id_cliente: pedido.id_cliente ?? null,
    cliente: (ctx.clientes.get(pedido.id_cliente) || {}).nombre || '',
    id_acopio: pedido.id_acopio ?? null,
    acopio: acopio.nombre || '',
    id_mina: acopio.id_mina ?? null,
    mina: (ctx.minas.get(acopio.id_mina) || {}).nombre || '',
    id_insumo: detalle.id_insumo ?? null,
    insumo: insumo.nombre || '',
    tipo_insumo: insumo.tipo_insumo || null,
    producto: detalle.nombre_producto || insumo.nombre || '',
    cantidad: aNumero(detalle.cantidad),
    unidad_medida: UNIDAD_POR_TIPO[insumo.tipo_insumo] || insumo.unidad_medida || null,
    moneda: pedido.moneda || null,
    // Siempre en pesos: los pedidos en dólares se pasan con su tasa de cambio.
    monto: detalle.cantidad === undefined ? null : redondear2(Number(detalle.cantidad) * Number(detalle.precio_unitario) * (pedido.moneda === 'USD' ? Number(pedido.tasa_cambio) || 0 : 1)),
    estado: o.estado,
    id_empleado: o.id_empleado ?? null,
    empleado: o.id_empleado ? (ctx.empleados.get(o.id_empleado) || {}).nombre_completo || '' : '',
    motivo_anulacion: o.estado === 'ANULADA' && anulacion ? anulacion.motivo : null,
    fecha_inicio: diaDe(o.fecha_inicio),
    fecha_entrega_estimada: diaDe(o.fecha_entrega_estimada),
    fecha_finalizacion: o.fecha_finalizacion ? diaHistorial(o.fecha_finalizacion) : null,
    cantidad_producida: registros.length ? redondear2(registros.reduce((s, r) => s + r.cantidad_producida, 0)) : null,
    registros,
    historial,
  };
}

async function cargar(id = null) {
  const donde = id === null ? undefined : { id_orden_produccion: id };
  const [ordenes, detalles, pedidos, registros, historial, clientes, empleados, acopios, minas, insumos] = await Promise.all([
    OrdenProduccion.findAll(donde),
    DetallePedido.findAll(),
    Pedido.findAll(),
    RegistroProduccion.findAll(donde),
    HistorialProduccion.findAll(donde),
    Cliente.findAll(),
    Empleado.findAll(),
    cacheAcopios.obtener(),
    Mina.findAll(),
    cacheInsumos.obtener(),
  ]);
  const ctx = {
    detalles: new Map(detalles.map((d) => [d.id_detalle_pedido, d])),
    pedidos: new Map(pedidos.map((p) => [p.id_pedido, p])),
    registros: agrupar(registros, 'id_orden_produccion'),
    historial: agrupar(historial, 'id_orden_produccion'),
    clientes: new Map(clientes.map((c) => [c.id_cliente, c])),
    empleados: new Map(empleados.map((e) => [e.id_empleado, e])),
    acopios: new Map(acopios.map((a) => [a.id_acopio, a])),
    minas: new Map(minas.map((m) => [m.id_mina, m])),
    insumos: new Map(insumos.map((i) => [i.id_insumo, i])),
  };
  return ordenes.map((o) => aPublico(o, ctx));
}

const listar = () => cargar();

async function obtener(id) {
  const [fila] = await cargar(id);
  if (!fila) throw new NotFoundError('Orden de producción no encontrada');
  return fila;
}

/**
 * Deja el pedido de acuerdo con sus órdenes: EN_PRODUCCION cuando alguna ya arrancó y LISTO cuando todas las vigentes terminaron.
 * No toca pedidos anulados ni entregados.
 */
async function sincronizarPedido(id_pedido, actor) {
  const pedido = await Pedido.findById(id_pedido);
  if (!pedido || !['ABIERTO', 'EN_PRODUCCION'].includes(pedido.estado)) return;
  const detalles = await DetallePedido.findAll({ id_pedido });
  const vivas = detalles.length
    ? await OrdenProduccion.findAll({ id_detalle_pedido: en(detalles.map((d) => d.id_detalle_pedido)), estado: ne('ANULADA') })
    : [];

  let nuevo = pedido.estado;
  if (vivas.length && vivas.every((o) => o.estado === 'FINALIZADA')) nuevo = 'LISTO';
  else if (pedido.estado === 'ABIERTO' && vivas.some((o) => o.estado !== 'PENDIENTE')) nuevo = 'EN_PRODUCCION';
  if (nuevo === pedido.estado) return;

  const ahora = new Date().toISOString();
  await Pedido.update(id_pedido, { estado: nuevo, row_version: (Number(pedido.row_version) || 1) + 1, fecha_actualizacion: ahora });
  await HistorialPedido.create({ id_pedido, estado: nuevo, motivo: null, id_usuario: actor ? actor.id_usuario : null, fecha: ahora });
}

/** Correos de los usuarios con rol Administrador que están activos (los que reciben los avisos de producción). */
async function correosAdministradores() {
  const rol = await Rol.findOne({ nombre: ci(rolAdmin) });
  if (!rol) return [];
  const vinculos = await UsuarioRol.findAll({ id_rol: rol.id_rol });
  const usuarios = await Promise.all(vinculos.map((v) => Usuario.findById(v.id_usuario)));
  return [...new Set(usuarios.filter((u) => u && u.estado === 'ACTIVO' && u.correo).map((u) => u.correo))];
}

/**
 * Avisa por correo al administrador cuando una producción pasa a EN_PROCESO (con su empleado encargado) y cuando se finaliza.
 * Nunca frena ni falla el cambio de estado: si no hay correo configurado o el envío falla, solo se registra en la consola del backend.
 */
function avisarAdministrador(evento, orden) {
  (async () => {
    const destinos = await correosAdministradores();
    for (const correo of destinos) {
      const usuario = await Usuario.findOne({ correo: ci(correo) });
      const { html, texto, asunto, adjuntos } = correoProduccion({
        nombre: usuario ? usuario.nombre_completo : 'Administrador',
        evento,
        codigo: String(orden.id_orden_produccion).padStart(3, '0'),
        empleado: orden.empleado,
        producto: orden.producto,
        cantidad: orden.cantidad === null ? '' : `${Number(orden.cantidad).toLocaleString('es-CO', { maximumFractionDigits: 6 })} ${orden.unidad_medida || ''}`.trim(),
        cliente: orden.cliente,
        pedido: orden.id_pedido ? `#${String(orden.id_pedido).padStart(3, '0')}` : '',
        entrega: String(orden.fecha_entrega_estimada || '').replace(/^(\d{4})-(\d{2})-(\d{2}).*$/, '$3/$2/$1'),
      });
      await mailer.enviarCorreo({ para: correo, asunto, texto, html, adjuntos });
    }
  })().catch((err) => console.error('[correo] No se pudo avisar de la producción:', err.message));
}

/** Valida que el empleado exista, esté activo y no esté a cargo de otra producción en proceso. */
async function validarEmpleadoDisponible(id_empleado, idOrden) {
  const empleado = await Empleado.findById(id_empleado);
  if (!empleado) throw invalido('id_empleado', 'El empleado no existe');
  if (empleado.estado !== 'ACTIVO') throw invalido('id_empleado', 'El empleado está inactivo');
  const ocupada = (await OrdenProduccion.findAll({ estado: 'EN_PROCESO', id_empleado })).find((o) => o.id_orden_produccion !== idOrden);
  if (ocupada) {
    throw new ConflictoError(`${empleado.nombre_completo} ya está a cargo de la producción #${String(ocupada.id_orden_produccion).padStart(3, '0')}. Quedará disponible cuando esa producción termine`);
  }
}

async function cambiarEstado(id, body, actor) {
  const datos = validarCambioEstadoProduccion(body);
  const orden = await OrdenProduccion.findById(id);
  if (!orden) throw new NotFoundError('Orden de producción no encontrada');
  const detalle = await DetallePedido.findById(orden.id_detalle_pedido);
  const pedido = await Pedido.findById(detalle.id_pedido);

  if (['ANULADO', 'ENTREGADO'].includes(pedido.estado)) {
    throw new ConflictoError(`El pedido está ${pedido.estado === 'ANULADO' ? 'anulado' : 'entregado'}: su producción ya no se puede modificar`);
  }
  if (orden.estado === 'ANULADA') throw new ConflictoError('Una producción anulada no se puede modificar');
  if (orden.estado === 'FINALIZADA') throw new ConflictoError('Una producción finalizada ya entró al inventario y no se puede modificar');
  if (datos.estado === 'EN_PROCESO' && orden.estado !== 'PENDIENTE') throw new ConflictoError('Solo una producción pendiente se puede iniciar');
  if (datos.estado === 'FINALIZADA' && orden.estado !== 'EN_PROCESO') throw new ConflictoError('Primero hay que iniciar la producción (pasarla a En proceso)');

  const id_usuario = actor ? actor.id_usuario : null;
  const ahora = new Date().toISOString();
  if (datos.estado === 'EN_PROCESO' && !datos.id_empleado) throw invalido('id_empleado', 'Elige el empleado encargado de la producción');
  let acopio = null;
  // Quién queda a cargo: el que se elige al iniciar; al finalizar es el mismo (solo las órdenes viejas, sin empleado, lo piden aquí).
  const id_empleado = datos.estado === 'FINALIZADA' ? orden.id_empleado ?? datos.id_empleado : datos.estado === 'EN_PROCESO' ? datos.id_empleado : null;
  if (datos.estado === 'FINALIZADA') acopio = (await cacheAcopios.obtener()).find((a) => a.id_acopio === pedido.id_acopio) || null;
  if (id_empleado && (datos.estado === 'EN_PROCESO' || !orden.id_empleado)) await validarEmpleadoDisponible(id_empleado, id);

  await transaccion(async () => {
    // Una sola producción a la vez por empleado: se bloquea y se vuelve a comprobar dentro de la transacción.
    if (datos.estado === 'EN_PROCESO') {
      await bloquear(`empleado:${id_empleado}`);
      await validarEmpleadoDisponible(id_empleado, id);
    }
    // Solo el oro comprado se transforma en el lingote producido; los materiales polimetálicos se miden en g/t y no se descuentan.
    const insumoProd = datos.estado === 'FINALIZADA' && env.PRODUCCION_DESCUENTA_MATERIA_PRIMA ? await Insumo.findById(detalle.id_insumo) : null;
    if (insumoProd && insumoProd.tipo_insumo === 'ORO') {
      await bloquear(`inventario:${detalle.id_insumo}:${pedido.id_acopio}`);
      const libre = await inventarioService.existencias(detalle.id_insumo, pedido.id_acopio, null);
      if (Number(detalle.cantidad) > libre + 1e-9) {
        throw new ConflictoError(`No hay material suficiente para finalizar: se necesitan ${Number(detalle.cantidad)} y en este acopio hay ${Math.round(libre * 1e6) / 1e6} sin asignar a pedidos. Registra la compra o el ingreso del material primero`);
      }
      await MovimientoInventario.create({
        id_acopio: pedido.id_acopio,
        id_insumo: detalle.id_insumo,
        id_mina: acopio ? acopio.id_mina ?? null : null,
        id_usuario,
        tipo_movimiento: 'AJUSTE_SALIDA',
        cantidad: Number(detalle.cantidad),
        fecha_movimiento: ahora,
        id_orden_produccion: id,
        estado: 'VIGENTE',
      });
    }
    await OrdenProduccion.update(id, {
      estado: datos.estado,
      ...(datos.estado === 'EN_PROCESO' || (datos.estado === 'FINALIZADA' && id_empleado) ? { id_empleado } : {}),
      ...(datos.estado === 'FINALIZADA' ? { fecha_finalizacion: ahora } : {}),
    });
    await HistorialProduccion.create({ id_orden_produccion: id, estado: datos.estado, motivo: datos.motivo, id_usuario, fecha: ahora });
    if (datos.estado === 'FINALIZADA') {
      const cantidad = Number(detalle.cantidad); // lo producido es lo pedido: lo pone el sistema
      const id_mina = acopio ? acopio.id_mina ?? null : null;
      await RegistroProduccion.create({
        id_orden_produccion: id,
        id_empleado,
        id_acopio: pedido.id_acopio,
        id_insumo: detalle.id_insumo,
        id_mina,
        fecha_produccion: datos.fecha_produccion || hoyISO(),
        cantidad_producida: cantidad,
      });
      await MovimientoInventario.create({
        id_acopio: pedido.id_acopio,
        id_insumo: detalle.id_insumo,
        id_mina,
        id_usuario,
        tipo_movimiento: 'ENTRADA_PRODUCCION',
        cantidad,
        fecha_movimiento: ahora,
        id_pedido: pedido.id_pedido,
        id_orden_produccion: id,
        estado: 'VIGENTE',
      });
    }
    await sincronizarPedido(pedido.id_pedido, actor);
  });
  const actualizada = await obtener(id);
  if (datos.estado === 'EN_PROCESO') avisarAdministrador('ASIGNADA', actualizada);
  else if (datos.estado === 'FINALIZADA') avisarAdministrador('FINALIZADA', actualizada);
  return actualizada;
}

module.exports = { listar, obtener, cambiarEstado };
