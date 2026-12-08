const MovimientoInventario = require('../models/MovimientoInventario');
const Insumo = require('../models/Insumo');
const Mina = require('../models/Mina');
const Acopio = require('../models/Acopio');
const Compra = require('../models/Compra');
const inventarioService = require('./inventarioService');
const { cacheInsumos } = require('./catalogosCache');
const { validarMaterial, validarAnulacion } = require('../validators/materialValidator');
const { UNIDAD_POR_TIPO } = require('../validators/insumoValidator');
const { DuplicadoError, NotFoundError, ConflictoError, ValidationError } = require('../errors');

/**
 * Materiales polimetálicos: entran al inventario A MANO (un ingreso = un movimiento AJUSTE_ENTRADA, en g/t) y salen con
 * la venta (esa salida la crea el módulo de ventas). Aquí se registran, editan y anulan los ingresos manuales.
 * El oro NO pasa por aquí: entra con las compras aprobadas.
 */

const invalido = (campo, mensaje) => new ValidationError('Hay datos inválidos', [{ campo, mensaje }]);
// Mediodía UTC: el día elegido se ve igual en UTC y en hora de Colombia (a medianoche UTC sería el día anterior).
const fechaMovimiento = (dia) => `${dia}T12:00:00Z`;

/** El insumo del material (se crea la primera vez que se registra ese nombre). */
async function insumoDelMaterial(nombre) {
  const buscar = async () =>
    (await Insumo.findAll({ tipo_insumo: 'POLIMETALICO' })).find((i) => String(i.nombre).trim().toLowerCase() === nombre.toLowerCase());
  let insumo = await buscar();
  if (!insumo) {
    try {
      insumo = await Insumo.create({ tipo_insumo: 'POLIMETALICO', nombre, unidad_medida: UNIDAD_POR_TIPO.POLIMETALICO, estado: 'ACTIVO' });
      cacheInsumos.limpiar();
    } catch (e) {
      if (!(e instanceof DuplicadoError)) throw e;
      insumo = await buscar(); // otro lo creó a la vez
    }
  }
  if (insumo.estado !== 'ACTIVO') throw invalido('nombre', `El material "${insumo.nombre}" está inactivo: actívalo en Insumos`);
  return insumo;
}

/** La mina y el acopio existen y están activos, el acopio es de esa mina, y la compra (si hay) existe y no está anulada. */
async function exigirReferencias(datos, actual = null) {
  const [mina, acopio, compra] = await Promise.all([
    Mina.findById(datos.id_mina),
    Acopio.findById(datos.id_acopio),
    datos.id_compra ? Compra.findById(datos.id_compra) : null,
  ]);
  if (!mina) throw invalido('id_mina', 'La mina no existe');
  if (mina.estado !== 'ACTIVO' && !(actual && actual.id_mina === datos.id_mina)) throw invalido('id_mina', 'La mina está inactiva');
  if (!acopio) throw invalido('id_acopio', 'El acopio no existe');
  if (acopio.id_mina !== datos.id_mina) throw invalido('id_acopio', 'El acopio no pertenece a la mina elegida');
  if (acopio.estado !== 'ACTIVO' && !(actual && actual.id_acopio === datos.id_acopio)) throw invalido('id_acopio', 'El acopio está inactivo');
  if (datos.id_compra) {
    if (!compra) throw invalido('id_compra', 'La compra no existe');
    if (compra.estado === 'ANULADA' && !(actual && actual.id_compra === datos.id_compra)) throw invalido('id_compra', 'La compra está anulada');
  }
}

/** Ingreso manual vigente: el único tipo de movimiento que se puede editar o anular desde Insumos. */
async function ingresoManual(id) {
  const mov = await MovimientoInventario.findById(id);
  if (!mov) throw new NotFoundError('Ingreso no encontrado');
  if (mov.tipo_movimiento !== 'AJUSTE_ENTRADA') {
    throw new ConflictoError(
      mov.id_compra
        ? 'Este ingreso viene de una compra: para anularlo, anula la compra'
        : 'Este movimiento lo genera otro módulo y no se puede modificar desde Insumos',
    );
  }
  if (mov.estado !== 'VIGENTE') throw new ConflictoError('Este ingreso ya está anulado');
  return mov;
}

async function crear(body, actor) {
  const datos = validarMaterial(body);
  await exigirReferencias(datos);
  const insumo = await insumoDelMaterial(datos.nombre);
  const mov = await MovimientoInventario.create({
    id_acopio: datos.id_acopio,
    id_insumo: insumo.id_insumo,
    id_mina: datos.id_mina,
    id_usuario: actor ? actor.id_usuario : null,
    tipo_movimiento: 'AJUSTE_ENTRADA',
    fecha_movimiento: fechaMovimiento(datos.fecha_ingreso),
    cantidad: datos.cantidad,
    id_compra: datos.id_compra,
    estado: 'VIGENTE',
  });
  return inventarioService.obtenerGuardado(mov); // sin releer todo el inventario: solo el insumo y el acopio de este ingreso
}

async function actualizar(id, body) {
  const actual = await ingresoManual(id);
  const datos = validarMaterial(body);
  await exigirReferencias(datos, actual);
  const insumo = await insumoDelMaterial(datos.nombre);
  await MovimientoInventario.update(id, {
    id_acopio: datos.id_acopio,
    id_insumo: insumo.id_insumo,
    id_mina: datos.id_mina,
    fecha_movimiento: fechaMovimiento(datos.fecha_ingreso),
    cantidad: datos.cantidad,
    id_compra: datos.id_compra,
  });
  return inventarioService.obtener(id);
}

async function anular(id, body) {
  const { motivo } = validarAnulacion(body);
  await ingresoManual(id);
  await MovimientoInventario.update(id, { estado: 'ANULADO', motivo_anulacion: motivo });
  return inventarioService.obtener(id);
}

module.exports = { crear, actualizar, anular };
