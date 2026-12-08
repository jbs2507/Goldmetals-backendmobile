const Abono = require('../models/Abono');
const Pedido = require('../models/Pedido');
const Cliente = require('../models/Cliente');
const Venta = require('../models/Venta');
const documentoService = require('./documentoService');
const { validarAbono } = require('../validators/abonoValidator');
const { validarAnulacion } = require('../validators/materialValidator');
const { aHoraColombia, redondear2 } = require('../validators/pedidoValidator');
const { codigoAbono, codigoPedido } = require('../utils/codigoAbono');
const { transaccion, bloquear } = require('../config/db');
const { ValidationError, NotFoundError, ConflictoError } = require('../errors');

/**
 * Abonos: los pagos de un pedido. El primero (el 90 %) se crea junto con el pedido (ver pedidoService) y es INICIAL;
 * aquí se registra el saldo (normalmente el 10 %) y se anulan los abonos que se hicieron por error.
 * El pedido guarda `valor_pagado` = suma de sus abonos VIGENTES; cuando queda pagado al 100 % ya se puede vender desde Ventas.
 */
// El saldo (10 %) solo se abona cuando Producción ya dejó el pedido listo (o ya se entregó): antes no.
const ESTADOS_PARA_SALDO = ['LISTO', 'ENTREGADO'];
const MENSAJE_SALDO_BLOQUEADO = 'El 10 % solo se puede abonar cuando Producción deje el pedido en LISTO';
const puedeAbonarse = (pedido) => ESTADOS_PARA_SALDO.includes(pedido.estado) && redondear2(Number(pedido.valor_total) - Number(pedido.valor_pagado)) > 0;

const invalido = (campo, mensaje) => new ValidationError('Hay datos inválidos', [{ campo, mensaje }]);
const aNumero = (v) => (v === null || v === undefined ? null : Number(v));

function aPublico(a, ctx) {
  const pedido = ctx.pedidos.get(a.id_pedido) || {};
  const total = aNumero(pedido.valor_total);
  const pagado = aNumero(pedido.valor_pagado);
  const documentos = ctx.documentos.get(String(a.id_pago)) || [];
  return {
    id_abono: a.id_pago,
    codigo: codigoAbono(a.id_pago),
    id_pedido: a.id_pedido,
    codigo_pedido: codigoPedido(a.id_pedido),
    id_cliente: pedido.id_cliente ?? null,
    cliente: (ctx.clientes.get(pedido.id_cliente) || {}).nombre || '',
    estado_pedido: pedido.estado || null,
    moneda: pedido.moneda || null,
    valor_total_pedido: total,
    valor_pagado_pedido: pagado,
    saldo_pedido: total === null ? null : redondear2(total - pagado),
    tipo_abono: a.tipo_abono,
    metodo_pago: a.metodo_pago || 'TRANSFERENCIA',
    // Para el botón Editar: el 10 % se puede abonar desde este abono (el inicial) solo si el pedido ya está listo y aún debe algo.
    puede_abonar_saldo: a.tipo_abono === 'INICIAL' && a.estado === 'VIGENTE' && Boolean(pedido.id_pedido) && puedeAbonarse(pedido),
    fecha_abono: aHoraColombia(a.fecha_pago),
    valor: aNumero(a.valor),
    cuenta_bancaria: a.cuenta_bancaria || null,
    estado: a.estado,
    motivo_anulacion: a.estado === 'ANULADO' ? a.motivo_anulacion || null : null,
    fecha_anulacion: a.fecha_anulacion ? aHoraColombia(a.fecha_anulacion) : null,
    comprobante: documentos.find((x) => x.tipo === 'COMPROBANTE_PAGO') || null,
  };
}

async function cargar(id = null) {
  const [abonos, pedidos, clientes, documentos] = await Promise.all([
    Abono.findAll(id === null ? undefined : { id_pago: id }),
    Pedido.findAll(),
    Cliente.findAll(),
    documentoService.mapaPorDueno('abono'),
  ]);
  const ctx = {
    pedidos: new Map(pedidos.map((p) => [p.id_pedido, p])),
    clientes: new Map(clientes.map((c) => [c.id_cliente, c])),
    documentos,
  };
  return abonos.map((a) => aPublico(a, ctx)).sort((x, y) => y.id_abono - x.id_abono);
}

const listar = () => cargar();

async function obtener(id) {
  const [fila] = await cargar(id);
  if (!fila) throw new NotFoundError('Abono no encontrado');
  return fila;
}

/** Pedidos a los que todavía se les puede abonar el saldo: ya LISTOS (Producción terminó) y con saldo por pagar. */
async function pendientes() {
  const [pedidos, clientes] = await Promise.all([Pedido.findAll(), Cliente.findAll()]);
  const nombres = new Map(clientes.map((c) => [c.id_cliente, c.nombre]));
  return pedidos
    .filter(puedeAbonarse)
    .map((p) => ({
      id_pedido: p.id_pedido,
      codigo: codigoPedido(p.id_pedido),
      cliente: nombres.get(p.id_cliente) || '',
      estado: p.estado,
      moneda: p.moneda,
      valor_total: aNumero(p.valor_total),
      valor_pagado: aNumero(p.valor_pagado),
      saldo_pendiente: redondear2(Number(p.valor_total) - Number(p.valor_pagado)),
    }))
    .sort((a, b) => b.id_pedido - a.id_pedido);
}

/** Registra un abono más (el saldo). Sin pasar del saldo pendiente del pedido. */
async function crear(body, actor) {
  const datos = validarAbono(body);
  const pedido = await Pedido.findById(datos.id_pedido);
  if (!pedido) throw invalido('id_pedido', 'El pedido no existe');
  if (pedido.estado === 'ANULADO') throw new ConflictoError('Un pedido anulado no recibe abonos');
  if (!ESTADOS_PARA_SALDO.includes(pedido.estado)) throw new ConflictoError(`${MENSAJE_SALDO_BLOQUEADO} (hoy está ${pedido.estado.replace('_', ' ')})`);
  const saldo = redondear2(Number(pedido.valor_total) - Number(pedido.valor_pagado));
  if (saldo <= 0) throw new ConflictoError('El pedido ya está pagado al 100 %');
  if (datos.valor > saldo + 1e-9) throw invalido('valor', `El abono no puede superar el saldo pendiente (${saldo} ${pedido.moneda})`);

  const id_usuario = actor ? actor.id_usuario : null;
  const creado = await transaccion(async () => {
    // Dos abonos al mismo pedido a la vez: el segundo espera y vuelve a leer el saldo que dejó el primero.
    await bloquear(`pedido:${pedido.id_pedido}`);
    const vigente = await Pedido.findById(pedido.id_pedido);
    const saldoVigente = redondear2(Number(vigente.valor_total) - Number(vigente.valor_pagado));
    if (saldoVigente <= 0) throw new ConflictoError('El pedido ya está pagado al 100 %');
    if (datos.valor > saldoVigente + 1e-9) throw invalido('valor', `El abono no puede superar el saldo pendiente (${saldoVigente} ${pedido.moneda})`);
    pedido.valor_pagado = vigente.valor_pagado;
    const abono = await Abono.create({
      id_pedido: pedido.id_pedido,
      id_usuario,
      tipo_abono: 'SALDO',
      fecha_pago: datos.fecha_abono,
      valor: datos.valor,
      metodo_pago: datos.metodo_pago,
      cuenta_bancaria: datos.cuenta_bancaria,
      estado: 'VIGENTE',
    });
    await Pedido.update(pedido.id_pedido, {
      valor_pagado: redondear2(Number(pedido.valor_pagado) + datos.valor),
      row_version: (Number(pedido.row_version) || 1) + 1,
      fecha_actualizacion: new Date().toISOString(),
    });
    return abono;
  });
  return obtener(creado.id_pago);
}

/** Anula un abono (el motivo es obligatorio). El inicial no se anula: se anula el pedido. */
async function anular(id, body) {
  const { motivo } = validarAnulacion(body);
  const abono = await Abono.findById(id);
  if (!abono) throw new NotFoundError('Abono no encontrado');
  if (abono.estado === 'ANULADO') throw new ConflictoError('Este abono ya está anulado');
  if (abono.tipo_abono === 'INICIAL') throw new ConflictoError('El abono inicial (90 %) no se anula: para devolverlo, anula el pedido');
  const pedido = await Pedido.findById(abono.id_pedido);
  if (!pedido) throw new NotFoundError('Pedido no encontrado');
  if (pedido.estado === 'ANULADO' || pedido.estado === 'ENTREGADO') {
    throw new ConflictoError(`Un pedido ${pedido.estado === 'ANULADO' ? 'anulado' : 'entregado'} ya no admite cambios en sus abonos`);
  }
  const ventas = await Venta.findAll({ id_pedido: pedido.id_pedido });
  if (ventas.some((v) => v.estado !== 'ANULADA')) throw new ConflictoError('El pedido tiene ventas registradas: primero anula esas ventas');

  await transaccion(async () => {
    await Abono.update(id, { estado: 'ANULADO', motivo_anulacion: motivo, fecha_anulacion: new Date().toISOString() });
    await Pedido.update(pedido.id_pedido, {
      valor_pagado: redondear2(Math.max(0, Number(pedido.valor_pagado) - Number(abono.valor))),
      row_version: (Number(pedido.row_version) || 1) + 1,
      fecha_actualizacion: new Date().toISOString(),
    });
  });
  return obtener(id);
}

module.exports = { listar, obtener, pendientes, crear, anular, ESTADOS_PARA_SALDO };
