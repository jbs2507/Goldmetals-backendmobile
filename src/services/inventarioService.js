const MovimientoInventario = require('../models/MovimientoInventario');
const Insumo = require('../models/Insumo');
const Acopio = require('../models/Acopio');
const Mina = require('../models/Mina');
const { hoyISO } = require('../utils/fechaUtils');
const { UNIDAD_POR_TIPO } = require('../validators/insumoValidator');

/**
 * Inventario: lo que dicen los movimientos (movimientos_inventario). Las compras aprobadas lo suben (ENTRADA_COMPRA) y,
 * cuando existan, las ventas lo bajarán (SALIDA_VENTA). Aquí solo se LEE: los movimientos los crean los módulos de origen.
 */
const ENTRADAS = ['ENTRADA_COMPRA', 'ENTRADA_PRODUCCION', 'AJUSTE_ENTRADA'];
const SALIDAS = ['SALIDA_VENTA', 'AJUSTE_SALIDA'];

const aNumero = (v) => (v === null || v === undefined ? null : Number(v));
const diaDe = (v) => (v ? hoyISO(v instanceof Date ? v : new Date(v)) : null); // día según la hora de Colombia

/**
 * Todos los movimientos de entrada y salida, del más reciente al más antiguo, con el nombre del insumo, el acopio y la mina.
 * `sentido` dice si suma ("ENTRADA") o resta ("SALIDA"); RESERVA y LIBERACION no mueven existencias y no se listan.
 */
async function cargarMapas() {
  const [movimientos, insumos, acopios, minas] = await Promise.all([
    MovimientoInventario.findAll(),
    Insumo.findAll(),
    Acopio.findAll(),
    Mina.findAll(),
  ]);
  return {
    movimientos,
    consumos: asignarConsumos(movimientos),
    insumos: new Map(insumos.map((i) => [i.id_insumo, i])),
    acopios: new Map(acopios.map((a) => [a.id_acopio, a])),
    minas: new Map(minas.map((m) => [m.id_mina, m])),
  };
}

/**
 * Qué ventas consumieron cada ingreso. El oro se guarda en "bolsas": el que entra por una compra (o a mano) forma una bolsa por
 * acopio e insumo; el que sale de Producción forma una bolsa por cada PEDIDO. Las ventas descuentan de su propia bolsa:
 * la venta de un pedido, del oro producido para ese pedido; la venta directa, del que no pertenece a ningún pedido.
 * Dentro de la bolsa se consume el ingreso más antiguo primero. Devuelve Map(id_movimiento del ingreso -> { ventas, consumido }).
 */
const claveBolsa = (m) => `${m.id_insumo}|${m.id_acopio}|${m.id_pedido ?? 'sin-pedido'}`;
const porFecha = (a, b) => new Date(a.fecha_movimiento) - new Date(b.fecha_movimiento) || a.id_movimiento - b.id_movimiento;

function asignarConsumos(movimientos) {
  const vigentes = movimientos.filter((m) => m.estado === 'VIGENTE');
  const bolsas = new Map();
  const bolsa = (m) => {
    const k = claveBolsa(m);
    if (!bolsas.has(k)) bolsas.set(k, { entradas: [], salidas: [] });
    return bolsas.get(k);
  };
  for (const m of vigentes) {
    if (ENTRADAS.includes(m.tipo_movimiento)) bolsa(m).entradas.push(m);
    else if (SALIDAS.includes(m.tipo_movimiento)) bolsa(m).salidas.push(m);
  }
  const resultado = new Map();
  const sobrantes = []; // ventas que no alcanzaron con su propia bolsa (hechas antes de separar el oro por pedido)
  const consumir = (cola, salida, falta) => {
    for (const c of cola) {
      if (falta <= 1e-9) break;
      if (c.libre <= 1e-9) continue;
      const toma = Math.min(c.libre, falta);
      c.libre -= toma;
      falta -= toma;
      const r = resultado.get(c.e.id_movimiento);
      r.consumido += toma;
      if (salida.id_venta) r.ventas.push({ id_venta: salida.id_venta, cantidad: redondear6(toma) });
    }
    return falta;
  };
  const colas = new Map();
  for (const [clave, { entradas, salidas }] of bolsas) {
    entradas.sort(porFecha);
    salidas.sort(porFecha);
    const cola = entradas.map((e) => ({ e, libre: Number(e.cantidad) }));
    colas.set(clave, cola);
    for (const e of entradas) resultado.set(e.id_movimiento, { ventas: [], consumido: 0 });
    for (const salida of salidas) {
      const falta = consumir(cola, salida, Number(salida.cantidad));
      if (falta > 1e-9) sobrantes.push({ salida, falta, libre: clave.endsWith('|sin-pedido') });
    }
  }
  // Lo que una venta tomó de más se descuenta de la otra bolsa del mismo insumo y acopio (la venta sin pedido, del oro de los pedidos,
  // el más antiguo primero; la de un pedido, del oro libre), para que las cuentas de los ingresos coincidan con las existencias totales.
  for (const { salida, falta, libre } of sobrantes) {
    const prefijo = `${salida.id_insumo}|${salida.id_acopio}|`;
    const otras = [...colas.entries()]
      .filter(([k]) => k.startsWith(prefijo) && k.endsWith('|sin-pedido') !== libre)
      .flatMap(([, c]) => c)
      .sort((x, y) => porFecha(x.e, y.e));
    consumir(otras, salida, falta);
  }
  return resultado;
}

const redondear6 = (n) => Math.round(n * 1e6) / 1e6;

function construir(m, mapas) {
  const insumo = mapas.insumos.get(m.id_insumo) || {};
  const consumo = mapas.consumos.get(m.id_movimiento);
  return {
    id_movimiento: m.id_movimiento,
    sentido: ENTRADAS.includes(m.tipo_movimiento) ? 'ENTRADA' : 'SALIDA',
    tipo_movimiento: m.tipo_movimiento,
    // Ingreso manual (material polimetálico registrado a mano): es el único que se edita o se anula desde Insumos.
    manual: m.tipo_movimiento === 'AJUSTE_ENTRADA',
    id_insumo: m.id_insumo,
    tipo_insumo: insumo.tipo_insumo || null,
    nombre: insumo.nombre || '',
    // La unidad sale del tipo (oro en g, arenas en g/t): así los insumos guardados antes en kg también se ven bien.
    unidad_medida: UNIDAD_POR_TIPO[insumo.tipo_insumo] || insumo.unidad_medida || null,
    cantidad: aNumero(m.cantidad),
    id_acopio: m.id_acopio,
    acopio: (mapas.acopios.get(m.id_acopio) || {}).nombre || '',
    id_mina: m.id_mina ?? null,
    mina: m.id_mina ? (mapas.minas.get(m.id_mina) || {}).nombre || '' : '',
    fecha_ingreso: diaDe(m.fecha_movimiento),
    id_compra: m.id_compra ?? null,
    id_venta: m.id_venta ?? null,
    // Pedido al que pertenece (el oro que sale de Producción nace de un pedido; el de una compra no tiene).
    id_pedido: m.id_pedido ?? null,
    // Solo los ingresos: qué ventas lo consumieron y cuánto queda disponible de él.
    ventas: consumo ? consumo.ventas : [],
    disponible: consumo ? redondear6(Number(m.cantidad) - consumo.consumido) : null,
    id_orden_produccion: m.id_orden_produccion ?? null,
    estado: m.estado,
    motivo_anulacion: m.motivo_anulacion || null,
  };
}

const cuenta = (m) => ENTRADAS.includes(m.tipo_movimiento) || SALIDAS.includes(m.tipo_movimiento);

async function listar() {
  const mapas = await cargarMapas();
  return mapas.movimientos
    .filter(cuenta)
    .map((m) => construir(m, mapas))
    .sort((a, b) => b.id_movimiento - a.id_movimiento);
}

/**
 * Un movimiento, con el mismo formato del listado. Lee el movimiento y luego solo los de su insumo y acopio (el reparto de ventas
 * entre ingresos nunca cruza de uno a otro, así el resultado es idéntico al del listado). Antes leía TODO el inventario para
 * devolver un solo movimiento, y al registrar un pedido con varios ingresos lo hacía una vez por cada ingreso.
 */
async function obtener(id) {
  const mov = await MovimientoInventario.findById(id);
  if (!mov || !cuenta(mov)) return null;
  return obtenerGuardado(mov);
}

/**
 * Igual que obtener(), pero para un movimiento que se acaba de guardar: no lee las tablas completas, solo los movimientos de su
 * mismo insumo y acopio (el reparto de ventas entre ingresos nunca cruza de un insumo o acopio a otro, así el resultado es el mismo)
 * y el insumo, el acopio y la mina de ese movimiento, todo en una sola tanda.
 */
async function obtenerGuardado(mov) {
  const [movimientos, insumo, acopio, mina] = await Promise.all([
    MovimientoInventario.findAll({ id_insumo: mov.id_insumo, id_acopio: mov.id_acopio }),
    Insumo.findById(mov.id_insumo),
    Acopio.findById(mov.id_acopio),
    mov.id_mina ? Mina.findById(mov.id_mina) : null,
  ]);
  const mapas = {
    movimientos,
    consumos: asignarConsumos(movimientos),
    insumos: new Map(insumo ? [[insumo.id_insumo, insumo]] : []),
    acopios: new Map(acopio ? [[acopio.id_acopio, acopio]] : []),
    minas: new Map(mina ? [[mina.id_mina, mina]] : []),
  };
  const m = movimientos.find((x) => x.id_movimiento === Number(mov.id_movimiento) && cuenta(x));
  return m ? construir(m, mapas) : null;
}

/**
 * Existencias físicas de un insumo en un acopio: entradas vigentes menos salidas vigentes (los movimientos anulados no cuentan).
 * Sin `id_pedido` cuenta todo el acopio. Con `id_pedido` solo cuenta la bolsa de ese pedido (lo producido para él menos lo
 * vendido de él); con `id_pedido: null`, solo lo que no pertenece a ningún pedido (compras, ingresos manuales, ventas directas).
 */
async function existencias(id_insumo, id_acopio, id_pedido) {
  if (id_pedido === undefined) {
    // Todo el acopio: la suma la hace la base (una fila por tipo de movimiento) en vez de traer cada movimiento.
    const totales = await MovimientoInventario.sumarPor(['tipo_movimiento'], 'cantidad', { id_insumo, id_acopio, estado: 'VIGENTE' });
    return totales.reduce((suma, t) => {
      if (ENTRADAS.includes(t.tipo_movimiento)) return suma + t.total;
      if (SALIDAS.includes(t.tipo_movimiento)) return suma - t.total;
      return suma;
    }, 0);
  }
  // Por pedido hace falta el reparto ingreso por ingreso (ver asignarConsumos): ahí sí se leen los movimientos.
  const vigentes = await MovimientoInventario.findAll({ id_insumo, id_acopio, estado: 'VIGENTE' });
  const consumos = asignarConsumos(vigentes);
  return vigentes
    .filter((m) => ENTRADAS.includes(m.tipo_movimiento) && (m.id_pedido ?? null) === id_pedido)
    .reduce((suma, m) => suma + Number(m.cantidad) - consumos.get(m.id_movimiento).consumido, 0);
}

module.exports = { listar, obtener, obtenerGuardado, existencias, asignarConsumos, ENTRADAS, SALIDAS };
