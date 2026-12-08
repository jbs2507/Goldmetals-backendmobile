const inventarioService = require('./inventarioService');
const { cacheInsumos } = require('./catalogosCache');
const DetallePedido = require('../models/DetallePedido');
const Pedido = require('../models/Pedido');
const { ne } = require('../models/criterios');
const { UNIDAD_POR_TIPO } = require('../validators/insumoValidator');
const { codigoIngreso } = require('../utils/codigoIngreso');

/** Insumos activos (oro y polimetálicos) para elegirlos en el formulario de pedidos, sin exigir el permiso del módulo Insumos. */
async function insumosActivos() {
  return (await cacheInsumos.obtener())
    .filter((i) => i.estado === 'ACTIVO')
    .map((i) => ({ id_insumo: i.id_insumo, nombre: i.nombre, tipo_insumo: i.tipo_insumo, unidad_medida: UNIDAD_POR_TIPO[i.tipo_insumo] || i.unidad_medida }));
}

/**
 * Ingresos de insumo (ORO-001, POL-001...) que todavía se pueden pedir: entradas vigentes con algo disponible, sin pedido y que no estén
 * ya en otro pedido (que no esté anulado). Se leen aquí para el formulario de pedidos, sin exigir el permiso del módulo Insumos.
 */
async function ingresosInsumoDisponibles() {
  // Solo las líneas que traen un ingreso y los pedidos anulados (antes se leían TODOS los detalles y TODOS los pedidos).
  const [movimientos, detalles, anuladosLeidos] = await Promise.all([
    inventarioService.listar(),
    DetallePedido.findAll({ id_movimiento: ne(null) }),
    Pedido.findAll({ estado: 'ANULADO' }),
  ]);
  const anulados = new Set(anuladosLeidos.map((p) => p.id_pedido));
  const enUso = new Set(detalles.filter((d) => !anulados.has(d.id_pedido)).map((d) => d.id_movimiento));
  return movimientos
    .filter((m) => m.sentido === 'ENTRADA' && m.estado === 'VIGENTE' && !m.id_pedido && Number(m.disponible) > 0 && !enUso.has(m.id_movimiento))
    .sort((a, b) => b.id_movimiento - a.id_movimiento)
    .map((m) => ({
      id_movimiento: m.id_movimiento,
      codigo: codigoIngreso(m.tipo_insumo, m.id_movimiento),
      id_insumo: m.id_insumo,
      tipo_insumo: m.tipo_insumo,
      unidad_medida: m.unidad_medida,
      cantidad: m.cantidad, // lo registrado en el ingreso
      disponible: m.disponible,
      acopio: m.acopio,
      mina: m.mina,
    }));
}

module.exports = { insumosActivos, ingresosInsumoDisponibles };
