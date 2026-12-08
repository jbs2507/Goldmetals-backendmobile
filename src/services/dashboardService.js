const Usuario = require('../models/Usuario');
const Cliente = require('../models/Cliente');
const Proveedor = require('../models/Proveedor');
const Empleado = require('../models/Empleado');
const Insumo = require('../models/Insumo');
const Venta = require('../models/Venta');
const Compra = require('../models/Compra');
const Pedido = require('../models/Pedido');
const DetallePedido = require('../models/DetallePedido');
const OrdenProduccion = require('../models/OrdenProduccion');
const RegistroProduccion = require('../models/RegistroProduccion');
const MovimientoInventario = require('../models/MovimientoInventario');
const { ENTRADAS, SALIDAS } = require('./inventarioService');
const { desde } = require('../models/criterios');
const { hoyISO, sumarMeses } = require('../utils/fechaUtils');

async function conteo(modelo, extra = {}) {
  const [total, activos] = await Promise.all([modelo.count(extra), modelo.count({ ...extra, estado: 'ACTIVO' })]);
  return { total, activos, inactivos: total - activos };
}


const redondear = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const MESES_GRAFICA = 6;
const MAX_PEDIDOS_EN_TARJETA = 8;
const ESTADOS_VIGENTES = ['ABIERTO', 'EN_PRODUCCION', 'LISTO'];

/** Valor en pesos: los dólares se pasan con la tasa que se guardó en cada venta o compra (COP por USD). */
function enPesos(valor, moneda, tasa) {
  const v = Number(valor) || 0;
  if (moneda === 'USD') return v * (Number(tasa) || 0);
  return v;
}

/** Día (YYYY-MM-DD, hora de Colombia) de una fecha que puede venir como texto (DATE) o como Date (TIMESTAMP). */
// Las fechas de compra se guardan a las 00:00 UTC (el día sale tal cual: pasarlas a hora de Colombia las movería al día anterior).
const diaDe = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v || '').slice(0, 10));

/** Cambio porcentual frente al mes anterior; null si el mes anterior no tuvo movimiento (no se puede comparar). */
const variacion = (actual, anterior) => (anterior > 0 ? Math.round(((actual - anterior) / anterior) * 100) : null);

/** Porcentaje de cada material sobre el total de ventas del período (suma 100). */
function repartir(porMaterial) {
  const total = Object.values(porMaterial).reduce((a, b) => a + b, 0);
  if (total <= 0) return [];
  return Object.entries(porMaterial)
    .filter(([, valor]) => valor > 0)
    .map(([material, valor]) => ({ material, valor: redondear(valor), porcentaje: Math.round((valor / total) * 1000) / 10 }));
}

/**
 * Plata del negocio, todo en pesos: ventas y compras del mes (con su comparación contra el mes anterior), las barras de los
 * últimos 6 meses y cómo se reparten las ventas entre oro y arenas polimetálicas. Las anuladas no cuentan.
 */
async function finanzas() {
  const hoy = hoyISO();
  const meses = Array.from({ length: MESES_GRAFICA }, (_, i) => sumarMeses(hoy, i - (MESES_GRAFICA - 1)).slice(0, 7));
  const mesActual = hoy.slice(0, 7);
  const anioActual = hoy.slice(0, 4);
  // Solo se leen las ventas y compras que la pantalla usa: desde el primer mes de la gráfica o desde el 1 de enero (lo que
  // caiga primero). Antes se leía TODO el historial en cada visita al dashboard, y crecía con cada venta y cada compra.
  const inicio = [`${meses[0]}-01`, `${anioActual}-01-01`].sort()[0];
  const [ventas, compras] = await Promise.all([Venta.findAll({ fecha_venta: desde(inicio) }), Compra.findAll({ fecha_compra: desde(inicio) })]);
  const serie = new Map(meses.map((m) => [m, { mes: m, ventas: 0, compras: 0 }]));
  const reparto = { dia: {}, mes: {}, anio: {} };

  for (const v of ventas) {
    if (v.estado === 'ANULADA') continue;
    const dia = diaDe(v.fecha_venta);
    const valor = enPesos(v.precio, v.moneda, v.tasa_cambio);
    if (serie.has(dia.slice(0, 7))) serie.get(dia.slice(0, 7)).ventas += valor;
    const sumar = (periodo) => { reparto[periodo][v.tipo_material] = (reparto[periodo][v.tipo_material] || 0) + valor; };
    if (dia === hoy) sumar('dia');
    if (dia.slice(0, 7) === mesActual) sumar('mes');
    if (dia.slice(0, 4) === anioActual) sumar('anio');
  }
  for (const c of compras) {
    if (c.estado === 'ANULADA') continue;
    const mes = diaDe(c.fecha_compra).slice(0, 7);
    if (serie.has(mes)) serie.get(mes).compras += enPesos(c.valor_total, c.moneda, c.tasa_cambio);
  }

  const lista = meses.map((m) => ({ mes: m, ventas: redondear(serie.get(m).ventas), compras: redondear(serie.get(m).compras) }));
  const actual = lista[lista.length - 1];
  const anterior = lista[lista.length - 2];
  return {
    moneda: 'COP',
    mes_actual: { ventas: actual.ventas, compras: actual.compras },
    variacion: { ventas: variacion(actual.ventas, anterior.ventas), compras: variacion(actual.compras, anterior.compras) },
    serie: lista,
    distribucion: { dia: repartir(reparto.dia), mes: repartir(reparto.mes), anio: repartir(reparto.anio) },
  };
}

/** Existencias de hoy: entradas vigentes menos salidas vigentes. Oro en gramos; material polimetálico en g/t (la unidad de los insumos, sea cual sea la que tengan guardada). */
async function stock() {
  // La base suma por insumo y tipo de movimiento (unas pocas filas); antes se traían TODOS los movimientos vigentes en cada visita.
  const [totales, insumos] = await Promise.all([MovimientoInventario.sumarPor(['id_insumo', 'tipo_movimiento'], 'cantidad', { estado: 'VIGENTE' }), Insumo.findAll()]);
  const porId = new Map(insumos.map((i) => [i.id_insumo, i]));
  let oro = 0;
  let polimetalicos = 0;
  for (const t of totales) {
    const signo = ENTRADAS.includes(t.tipo_movimiento) ? 1 : SALIDAS.includes(t.tipo_movimiento) ? -1 : 0;
    if (!signo) continue;
    const insumo = porId.get(t.id_insumo) || {};
    const cantidad = signo * t.total;
    if (insumo.tipo_insumo === 'ORO') oro += cantidad;
    else if (insumo.tipo_insumo === 'POLIMETALICO') polimetalicos += cantidad;
  }
  return { oro_g: redondear(oro), polimetalicos_gt: redondear(polimetalicos) };
}

/**
 * Pedidos vigentes (ABIERTO, EN_PRODUCCION o LISTO: aún no entregados ni anulados), uno por pedido en la tarjeta de su material.
 * piden = lo que pidió el cliente; listo = lo ya producido (órdenes finalizadas). Salen primero los que se entregan antes.
 */
async function pedidosVigentes() {
  const [pedidos, detalles, ordenes, registros, clientes, insumos] = await Promise.all([
    Pedido.findAll(),
    DetallePedido.findAll(),
    OrdenProduccion.findAll(),
    RegistroProduccion.findAll(),
    Cliente.findAll(),
    Insumo.findAll(),
  ]);
  const cliente = new Map(clientes.map((c) => [c.id_cliente, c.nombre]));
  const tipoDe = new Map(insumos.map((i) => [i.id_insumo, i.tipo_insumo]));
  const producidoPorOrden = new Map();
  for (const r of registros) producidoPorOrden.set(r.id_orden_produccion, (producidoPorOrden.get(r.id_orden_produccion) || 0) + Number(r.cantidad_producida));
  const ordenDe = new Map(ordenes.map((o) => [o.id_detalle_pedido, o]));

  const grupos = { ORO: new Map(), POLIMETALICO: new Map() };
  const vigentes = new Map(pedidos.filter((p) => ESTADOS_VIGENTES.includes(p.estado)).map((p) => [p.id_pedido, p]));
  for (const d of detalles) {
    const p = vigentes.get(d.id_pedido);
    const grupo = grupos[tipoDe.get(d.id_insumo)];
    if (!p || !grupo) continue;
    const orden = ordenDe.get(d.id_detalle_pedido);
    const fila = grupo.get(p.id_pedido) || {
      id_pedido: p.id_pedido,
      cliente: cliente.get(p.id_cliente) || '',
      estado: p.estado,
      entrega: diaDe(p.fecha_entrega),
      piden: 0,
      listo: 0,
    };
    fila.piden += Number(d.cantidad);
    if (orden && orden.estado === 'FINALIZADA') fila.listo += producidoPorOrden.get(orden.id_orden_produccion) ?? Number(d.cantidad);
    grupo.set(p.id_pedido, fila);
  }

  const armar = (mapa) => {
    const todos = [...mapa.values()]
      .map((f) => ({ ...f, piden: redondear(f.piden), listo: redondear(f.listo) }))
      .sort((a, b) => a.entrega.localeCompare(b.entrega) || a.id_pedido - b.id_pedido);
    return { total: todos.length, items: todos.slice(0, MAX_PEDIDOS_EN_TARJETA) };
  };
  return { oro: armar(grupos.ORO), polimetalicos: armar(grupos.POLIMETALICO) };
}

/**
 * Tarjetas del Dashboard: solo se calcula y se envía lo que el rol puede ver (cada bloque exige el permiso "ver" de su módulo).
 * Lo que el rol no puede ver NO viaja en la respuesta (el Dashboard no lo dibuja, en vez de mostrarlo en cero).
 * `permisos` es la lista del usuario ("ventas.ver", "datos.estadisticas"...); sin ella se devuelve todo.
 * Los conteos de usuarios, clientes, proveedores, empleados e insumos (14 consultas) NO los usa el Dashboard: solo se calculan si se piden
 * con { conteos: true } (en la API, ?conteos=1). Así cada visita al Dashboard hace la mitad de consultas.
 */
async function resumen(permisos = null, { conteos = false } = {}) {
  const puede = (clave) => !permisos || permisos.includes(clave);
  const verVentas = puede('ventas.ver');
  const verCompras = puede('compras.ver');
  const nada = Promise.resolve(undefined);
  const [usuarios, clientes, proveedores, empleados, insumos, oro, polimetalicos, dinero, existencias, pedidos] = await Promise.all([
    conteos && puede('usuarios.ver') ? conteo(Usuario) : nada,
    conteos && puede('clientes.ver') ? conteo(Cliente) : nada,
    conteos && puede('proveedores.ver') ? conteo(Proveedor) : nada,
    conteos && puede('empleados.ver') ? conteo(Empleado) : nada,
    conteos && puede('insumos.ver') ? conteo(Insumo) : nada,
    conteos && puede('insumos.ver') ? conteo(Insumo, { tipo_insumo: 'ORO' }) : nada,
    conteos && puede('insumos.ver') ? conteo(Insumo, { tipo_insumo: 'POLIMETALICO' }) : nada,
    verVentas || verCompras ? finanzas() : nada,
    puede('insumos.ver') ? stock() : nada,
    puede('pedidos.ver') ? pedidosVigentes() : nada,
  ]);

  // Las finanzas se recortan: quien ve ventas pero no compras (o al revés) solo recibe su parte.
  let finanzasVisibles;
  if (dinero) {
    finanzasVisibles = { moneda: dinero.moneda, mes_actual: {}, variacion: {}, serie: dinero.serie.map((m) => ({ mes: m.mes })) };
    if (verVentas) {
      finanzasVisibles.mes_actual.ventas = dinero.mes_actual.ventas;
      finanzasVisibles.variacion.ventas = dinero.variacion.ventas;
      finanzasVisibles.distribucion = dinero.distribucion;
      finanzasVisibles.serie.forEach((m, i) => { m.ventas = dinero.serie[i].ventas; });
    }
    if (verCompras) {
      finanzasVisibles.mes_actual.compras = dinero.mes_actual.compras;
      finanzasVisibles.variacion.compras = dinero.variacion.compras;
      finanzasVisibles.serie.forEach((m, i) => { m.compras = dinero.serie[i].compras; });
    }
  }

  const respuesta = {
    usuarios,
    clientes,
    proveedores,
    empleados,
    insumos: insumos ? { ...insumos, oro, polimetalicos } : undefined,
    finanzas: finanzasVisibles,
    stock: existencias,
    pedidos_vigentes: pedidos,
    generado: new Date().toISOString(),
  };
  // JSON.stringify ya omite los undefined; se limpian también para quien use el objeto directo.
  return Object.fromEntries(Object.entries(respuesta).filter(([, v]) => v !== undefined));
}

module.exports = { resumen };
