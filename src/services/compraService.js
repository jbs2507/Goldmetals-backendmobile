const Compra = require('../models/Compra');
const DetalleCompra = require('../models/DetalleCompra');
const HistorialCompra = require('../models/HistorialCompra');
const MovimientoInventario = require('../models/MovimientoInventario');
const Proveedor = require('../models/Proveedor');
const Acopio = require('../models/Acopio');
const Mina = require('../models/Mina');
const Insumo = require('../models/Insumo');
const Ley = require('../models/Ley');
const documentoService = require('./documentoService');
const { cacheAcopios, cacheInsumos } = require('./catalogosCache');
const { validarCompra, validarCambioEstadoCompra } = require('../validators/compraValidator');
const { transaccion } = require('../config/db');
const { hoyISO } = require('../utils/fechaUtils');
const { ValidationError, NotFoundError, ConflictoError } = require('../errors');

/**
 * Compras: encabezado (compras) + líneas (detalles_compra) + rastro de estados (historial_compra).
 * Una compra nace APROBADA: apenas se crea, el inventario sube (movimientos_inventario: ENTRADA_COMPRA por línea, que es lo que
 * Insumos muestra como oro). Ya no hay botón ni estado para aprobar. Si se anula, esas entradas quedan ANULADAS con su motivo.
 * Una compra no se elimina: se anula y queda el rastro. (Las compras REGISTRADAS que quedaron de antes pasan a APROBADA al editarlas.)
 */

const invalido = (campo, mensaje) => new ValidationError('Hay datos inválidos', [{ campo, mensaje }]);


const aNumero = (v) => (v === null || v === undefined ? null : Number(v));
// fecha_compra se guarda a las 00:00 UTC del día elegido (TIMESTAMP sin zona), así que el día sale tal cual.
const diaDe = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const diaHistorial = (v) => hoyISO(v instanceof Date ? v : new Date(v)); // día según la hora de Colombia

const minaDelAcopio = (idAcopio, ctx) => {
  const acopio = ctx.acopios.get(idAcopio);
  return (acopio && ctx.minas.get(acopio.id_mina)) || {};
};

function aPublico(c, ctx) {
  const detalles = (ctx.detalles.get(c.id_compra) || []).map((d) => ({
    id_detalle_compra: d.id_detalle_compra,
    id_insumo: d.id_insumo,
    insumo: (ctx.insumos.get(d.id_insumo) || {}).nombre || null,
    id_mina: d.id_mina ?? null,
    id_ley: d.id_ley ?? null,
    ley_nombre: d.id_ley ? (ctx.leyes.get(d.id_ley) || {}).nombre || null : null,
    peso: aNumero(d.peso),
    ley: aNumero(d.ley),
    precio_unitario: aNumero(d.precio_unitario),
    valor_regalias: aNumero(d.valor_regalias),
    valor_total: aNumero(d.valor_total),
  }));
  const historial = (ctx.historial.get(c.id_compra) || []).map((h) => ({ estado: h.estado, fecha: diaHistorial(h.fecha), motivo: h.motivo || '' }));
  const anulacion = [...historial].reverse().find((h) => h.estado === 'ANULADA');
  return {
    id_compra: c.id_compra,
    fecha_compra: diaDe(c.fecha_compra),
    id_proveedor: c.id_proveedor,
    proveedor: (ctx.proveedores.get(c.id_proveedor) || {}).razon_social || '',
    id_acopio: c.id_acopio,
    acopio: (ctx.acopios.get(c.id_acopio) || {}).nombre || '',
    // Dónde se hizo la compra: la mina del acopio y su departamento / municipio.
    mina: minaDelAcopio(c.id_acopio, ctx).nombre || '',
    departamento: c.departamento || minaDelAcopio(c.id_acopio, ctx).departamento || null, // el de la compra; si no tiene, el de la mina
    municipio: minaDelAcopio(c.id_acopio, ctx).municipio || null,
    moneda: c.moneda,
    tasa_cambio: aNumero(c.tasa_cambio),
    valor_total: aNumero(c.valor_total),
    estado: c.estado,
    motivo_anulacion: c.estado === 'ANULADA' && anulacion ? anulacion.motivo : null,
    detalles,
    historial,
    documentos: ctx.documentos.get(String(c.id_compra)) || [],
  };
}

const agrupar = (filas) => {
  const mapa = new Map();
  for (const f of filas) mapa.set(f.id_compra, [...(mapa.get(f.id_compra) || []), f]);
  return mapa;
};

/** Compras (todas, o solo una) con todo lo que la pantalla necesita, en UNA tanda de consultas en paralelo. */
async function cargar(id = null) {
  const donde = id === null ? undefined : { id_compra: id };
  const [compras, detalles, historial, proveedores, acopios, insumos, documentos, leyes, minas] = await Promise.all([
    Compra.findAll(donde),
    DetalleCompra.findAll(donde),
    HistorialCompra.findAll(donde),
    Proveedor.findAll(),
    cacheAcopios.obtener(),
    cacheInsumos.obtener(),
    documentoService.mapaPorDueno('compra'),
    Ley.findAll(),
    Mina.findAll(),
  ]);
  const ctx = {
    detalles: agrupar(detalles),
    historial: agrupar(historial),
    proveedores: new Map(proveedores.map((p) => [p.id_proveedor, p])),
    acopios: new Map(acopios.map((a) => [a.id_acopio, a])),
    insumos: new Map(insumos.map((i) => [i.id_insumo, i])),
    leyes: new Map(leyes.map((l) => [l.id_ley, l])),
    minas: new Map(minas.map((m) => [m.id_mina, m])),
    documentos,
  };
  return compras.map((c) => aPublico(c, ctx));
}

const listar = () => cargar();

async function obtener(id) {
  const [fila] = await cargar(id);
  if (!fila) throw new NotFoundError('Compra no encontrada');
  return fila;
}

/** Acopios (con el nombre de su mina) para el selector del formulario de compras. */
async function acopiosConMina() {
  const [acopios, minas] = await Promise.all([cacheAcopios.obtener(), Mina.findAll()]);
  const porId = new Map(minas.map((m) => [m.id_mina, m]));
  return acopios.map((a) => ({ id_acopio: a.id_acopio, nombre: a.nombre, id_mina: a.id_mina, mina: (porId.get(a.id_mina) || {}).nombre || '', departamento: (porId.get(a.id_mina) || {}).departamento || null, municipio: (porId.get(a.id_mina) || {}).municipio || null, estado: a.estado }));
}

/** Insumos desde la caché; si falta uno (recién creado en el módulo Insumos), se consulta. */
async function insumoPorId(id) {
  const delCache = (await cacheInsumos.obtener()).find((i) => i.id_insumo === id);
  return delCache || Insumo.findById(id);
}

/** Insumo "Oro" (se crea la primera vez si no existe): es el de las compras que no indican insumo. */
async function insumoOro() {
  const todos = await cacheInsumos.obtener();
  const activos = todos.filter((i) => i.tipo_insumo === 'ORO' && i.estado === 'ACTIVO');
  let oro = activos.find((i) => String(i.nombre).trim().toLowerCase() === 'oro') || activos[0];
  if (!oro) {
    const inactivo = todos.find((i) => i.tipo_insumo === 'ORO');
    if (inactivo) throw invalido('id_insumo', `El insumo "${inactivo.nombre}" está inactivo: actívalo en Insumos`);
    oro = await Insumo.create({ tipo_insumo: 'ORO', nombre: 'Oro', unidad_medida: 'g', estado: 'ACTIVO' });
    cacheInsumos.limpiar();
  }
  return oro;
}

/**
 * El proveedor, el acopio, las minas y los insumos tienen que existir; proveedor y acopio, estar activos (salvo que ya fueran
 * los de la compra). Todo se consulta a la vez (y acopios e insumos salen de la caché), no uno tras otro.
 * Devuelve las líneas listas, más los registros leídos (se usan para armar la respuesta sin volver a consultar).
 */
async function exigirReferencias(datos, actual = null, leyesActuales = new Set()) {
  const idsMinas = [...new Set(datos.detalles.map((d) => d.id_mina).filter(Boolean))];
  const idsInsumos = [...new Set(datos.detalles.map((d) => d.id_insumo).filter(Boolean))];
  const idsLeyes = [...new Set(datos.detalles.map((d) => d.id_ley).filter(Boolean))];
  const necesitaOro = datos.detalles.some((d) => !d.id_insumo);

  const acopioCambia = !(actual && actual.id_acopio === datos.id_acopio);
  const [proveedor, acopios, oro, insumosExplicitos, minas, leyesLeidas, minaDelAcopio] = await Promise.all([
    Proveedor.findById(datos.id_proveedor),
    cacheAcopios.obtener(),
    necesitaOro ? insumoOro() : null,
    Promise.all(idsInsumos.map(insumoPorId)),
    Promise.all(idsMinas.map((id) => Mina.findById(id))),
    Promise.all(idsLeyes.map((id) => Ley.findById(id))),
    // La mina del acopio también va en la misma tanda (antes era un viaje más a la base, uno detrás del otro).
    acopioCambia
      ? cacheAcopios.obtener().then((lista) => {
          const a = lista.find((x) => x.id_acopio === datos.id_acopio);
          return a ? Mina.findById(a.id_mina) : null;
        })
      : null,
  ]);
  const acopio = acopios.find((a) => a.id_acopio === datos.id_acopio);

  if (!proveedor) throw invalido('id_proveedor', 'El proveedor no existe');
  if (proveedor.estado !== 'ACTIVO' && !(actual && actual.id_proveedor === datos.id_proveedor)) throw invalido('id_proveedor', 'El proveedor está inactivo');
  if (!acopio) throw invalido('id_acopio', 'El acopio no existe');
  if (acopio.estado !== 'ACTIVO' && !(actual && actual.id_acopio === datos.id_acopio)) throw invalido('id_acopio', 'El acopio está inactivo');
  // Un acopio nuevo en la compra debe pertenecer a una mina activa (módulo Minas y acopios).
  if (acopioCambia && minaDelAcopio && minaDelAcopio.estado !== 'ACTIVO') throw invalido('id_acopio', 'La mina de ese acopio está inactiva');
  idsMinas.forEach((id, i) => {
    if (!minas[i]) throw invalido('id_mina', 'La mina no existe');
  });

  // La ley (módulo Leyes) tiene que existir y estar activa, salvo que la compra ya la usara.
  const leyes = new Map();
  idsLeyes.forEach((id, i) => {
    if (!leyesLeidas[i]) throw invalido('id_ley', 'La ley no existe');
    if (leyesLeidas[i].estado !== 'ACTIVO' && !leyesActuales.has(id)) throw invalido('id_ley', 'La ley está inactiva');
    leyes.set(id, leyesLeidas[i]);
  });

  const insumos = new Map();
  if (oro) insumos.set(oro.id_insumo, oro);
  idsInsumos.forEach((id, i) => {
    if (!insumosExplicitos[i]) throw invalido('id_insumo', 'El insumo no existe');
    if (insumosExplicitos[i].estado !== 'ACTIVO') throw invalido('id_insumo', 'El insumo está inactivo');
    insumos.set(id, insumosExplicitos[i]);
  });

  const detalles = datos.detalles.map((d) => ({ ...d, id_insumo: d.id_insumo || oro.id_insumo }));
  return { detalles, proveedor, acopio, insumos, leyes };
}

const camposCompra = (datos) => ({
  id_acopio: datos.id_acopio,
  id_proveedor: datos.id_proveedor,
  // TIMESTAMP sin zona: se manda como texto "AAAA-MM-DDT00:00:00Z" para que la base guarde ese día exacto (un Date se corre según la zona del servidor).
  fecha_compra: `${datos.fecha_compra}T00:00:00Z`,
  departamento: datos.departamento,
  moneda: datos.moneda,
  tasa_cambio: datos.tasa_cambio,
  valor_total: datos.valor_total,
});

/** Todas las líneas en UNA consulta. */
const guardarDetalles = (id_compra, detalles) =>
  DetalleCompra.createMany(
    detalles.map((d) => ({
      id_compra,
      id_insumo: d.id_insumo,
      id_mina: d.id_mina,
      id_ley: d.id_ley,
      peso: d.peso,
      ley: d.ley,
      precio_unitario: d.precio_unitario,
      valor_regalias: d.valor_regalias,
      valor_total: d.valor_total,
    })),
  );

/** Las entradas vigentes de la compra pasan a ANULADO (una sola consulta, sean las que sean). */
const anularEntradas = (id_compra, motivo) =>
  MovimientoInventario.updateWhere({ id_compra, estado: 'VIGENTE' }, { estado: 'ANULADO', motivo_anulacion: motivo });

/** Una entrada de inventario por línea, todas en UNA consulta. */
const registrarEntradas = (compra, detalles, actor) =>
  MovimientoInventario.createMany(
    detalles.map((d) => ({
      id_acopio: compra.id_acopio,
      id_insumo: d.id_insumo,
      id_mina: d.id_mina ?? null,
      id_usuario: actor ? actor.id_usuario : null,
      tipo_movimiento: 'ENTRADA_COMPRA',
      cantidad: d.peso,
      fecha_movimiento: new Date().toISOString(),
      id_compra: compra.id_compra,
      estado: 'VIGENTE',
    })),
  );

/**
 * Deja el rastro y el inventario de acuerdo con el estado nuevo. `compra` trae el acopio vigente y el estado de ANTES.
 * rehacer: la compra se editó, así que sus entradas de inventario (si estaba aprobada) se anulan y se vuelven a crear.
 */
async function aplicarEstado(compra, detalles, nuevoEstado, motivo, actor, { rehacer = false } = {}) {
  const antes = compra.estado;
  const cambio = antes !== nuevoEstado;
  if (cambio) {
    await HistorialCompra.create({ id_compra: compra.id_compra, estado: nuevoEstado, motivo: motivo || null, id_usuario: actor ? actor.id_usuario : null, fecha: new Date().toISOString() });
  }
  if (antes === 'APROBADA' && (cambio || rehacer)) {
    const porque = !cambio ? 'Compra editada' : nuevoEstado === 'ANULADA' ? motivo : 'La compra volvió a registrada';
    await anularEntradas(compra.id_compra, porque);
  }
  if (nuevoEstado === 'APROBADA' && (cambio || rehacer)) await registrarEntradas(compra, detalles, actor);
}

async function crear(body, actor) {
  const datos = validarCompra(body, { creacion: true });
  const { detalles, proveedor, acopio, insumos, leyes } = await exigirReferencias(datos);
  const estado = 'APROBADA'; // siempre: el oro entra al inventario en el mismo momento en que se crea la compra
  const id_usuario = actor ? actor.id_usuario : null;

  const { compra, lineas, rastro } = await transaccion(async () => {
    const creada = await Compra.create({ ...camposCompra(datos), id_usuario, estado });
    const filas = await guardarDetalles(creada.id_compra, detalles);
    const fila = await HistorialCompra.create({ id_compra: creada.id_compra, estado, motivo: null, id_usuario, fecha: new Date().toISOString() });
    if (estado === 'APROBADA') await registrarEntradas(creada, detalles, actor);
    return { compra: creada, lineas: filas, rastro: fila };
  });

  // La respuesta se arma con lo que ya se tiene: no hace falta volver a leer todo de la base (solo la mina, para el departamento).
  const minaDeLaCompra = await Mina.findById(acopio.id_mina);
  return aPublico(compra, {
    minas: new Map(minaDeLaCompra ? [[minaDeLaCompra.id_mina, minaDeLaCompra]] : []),
    detalles: new Map([[compra.id_compra, lineas]]),
    historial: new Map([[compra.id_compra, [rastro]]]),
    proveedores: new Map([[proveedor.id_proveedor, proveedor]]),
    acopios: new Map([[acopio.id_acopio, acopio]]),
    insumos,
    leyes,
    documentos: new Map(),
  });
}

async function actualizar(id, body, actor) {
  const actual = await Compra.findById(id);
  if (!actual) throw new NotFoundError('Compra no encontrada');
  if (actual.estado === 'ANULADA') throw new ConflictoError('Una compra anulada no se puede editar');

  const datos = validarCompra(body, { creacion: false, fechaOriginal: diaDe(actual.fecha_compra) });
  // Editar nunca deja una compra sin aprobar: solo cambia si se anula (con motivo).
  const nuevoEstado = datos.estado === 'ANULADA' ? 'ANULADA' : 'APROBADA';
  if (nuevoEstado === 'ANULADA' && datos.motivo.length < 5) throw invalido('motivo', 'Escribe el motivo de la anulación (mínimo 5 caracteres)');
  const detallesActuales = await DetalleCompra.findAll({ id_compra: id });
  const { detalles } = await exigirReferencias(datos, actual, new Set(detallesActuales.map((d) => d.id_ley).filter(Boolean)));

  await transaccion(async () => {
    await Compra.update(id, {
      ...camposCompra(datos),
      estado: nuevoEstado,
      row_version: (Number(actual.row_version) || 1) + 1,
      fecha_actualizacion: new Date().toISOString(),
    });
    await DetalleCompra.removeWhere({ id_compra: id });
    await guardarDetalles(id, detalles);
    await aplicarEstado({ ...actual, id_acopio: datos.id_acopio }, detalles, nuevoEstado, datos.motivo, actor, { rehacer: true });
  });
  return obtener(id);
}

async function cambiarEstado(id, body, actor) {
  const { estado, motivo } = validarCambioEstadoCompra(body);
  // La compra y sus líneas se leen a la vez.
  const [actual, detalles] = await Promise.all([Compra.findById(id), DetalleCompra.findAll({ id_compra: id })]);
  if (!actual) throw new NotFoundError('Compra no encontrada');
  if (actual.estado === 'ANULADA') throw new ConflictoError('Una compra anulada no se puede modificar');
  if (actual.estado === estado) return obtener(id);

  await transaccion(async () => {
    await Compra.update(id, {
      estado,
      row_version: (Number(actual.row_version) || 1) + 1,
      fecha_actualizacion: new Date().toISOString(),
    });
    await aplicarEstado(actual, detalles, estado, motivo, actor);
  });
  return obtener(id);
}

module.exports = { listar, obtener, crear, actualizar, cambiarEstado, acopiosConMina };
