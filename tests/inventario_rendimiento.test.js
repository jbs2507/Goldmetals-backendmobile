const test = require('node:test');
const assert = require('node:assert/strict');
require('./helpers'); // primero: fija NODE_ENV=test antes de cargar el resto
const MemoryModel = require('../src/models/MemoryModel');
const Insumo = require('../src/models/Insumo');
const MovimientoInventario = require('../src/models/MovimientoInventario');
const inventarioService = require('../src/services/inventarioService');
const dashboardService = require('../src/services/dashboardService');

const { ENTRADAS, SALIDAS } = inventarioService;
const redondear = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/** Inventario aleatorio (siempre el mismo) con lo difícil: ventas que se pasan de su bolsa, anulados, reservas, varios insumos y acopios. */
async function sembrar() {
  const oro = await Insumo.create({ nombre: 'Oro test', tipo_insumo: 'ORO', unidad_medida: 'g', estado: 'ACTIVO' });
  const poli = await Insumo.create({ nombre: 'Poli test', tipo_insumo: 'POLIMETALICO', unidad_medida: 'g/t', estado: 'ACTIVO' });
  let semilla = 99;
  const azar = () => (semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648;
  const cantidad = () => Math.round((1 + azar() * 500) * 100) / 100; // 2 decimales
  let dia = 0;
  const fecha = () => new Date(Date.UTC(2026, 0, 1) + (dia++) * 3600 * 1000 * 7).toISOString();
  const mov = (extra) => MovimientoInventario.create({ id_mina: null, id_usuario: 1, id_compra: null, id_venta: null, id_pedido: null, id_orden_produccion: null, estado: 'VIGENTE', fecha_movimiento: fecha(), ...extra });
  for (const insumo of [oro, poli]) {
    for (const acopio of [1, 2]) {
      for (let i = 0; i < 6; i++) await mov({ id_insumo: insumo.id_insumo, id_acopio: acopio, tipo_movimiento: 'ENTRADA_COMPRA', cantidad: cantidad(), id_compra: i + 1 });
      for (let p = 1; p <= 3; p++) await mov({ id_insumo: insumo.id_insumo, id_acopio: acopio, tipo_movimiento: 'ENTRADA_PRODUCCION', cantidad: cantidad(), id_pedido: p, id_orden_produccion: p });
      await mov({ id_insumo: insumo.id_insumo, id_acopio: acopio, tipo_movimiento: 'AJUSTE_ENTRADA', cantidad: cantidad() });
      // ventas: unas dentro de su bolsa y otras que se pasan (se descuentan de la otra bolsa)
      for (let v = 1; v <= 8; v++) {
        await mov({ id_insumo: insumo.id_insumo, id_acopio: acopio, tipo_movimiento: 'SALIDA_VENTA', cantidad: cantidad() * (v % 3 === 0 ? 3 : 1), id_venta: v, id_pedido: v % 2 ? null : (v % 3) + 1 });
      }
      await mov({ id_insumo: insumo.id_insumo, id_acopio: acopio, tipo_movimiento: 'AJUSTE_SALIDA', cantidad: cantidad() });
      await mov({ id_insumo: insumo.id_insumo, id_acopio: acopio, tipo_movimiento: 'RESERVA', cantidad: cantidad() });
      await mov({ id_insumo: insumo.id_insumo, id_acopio: acopio, tipo_movimiento: 'LIBERACION', cantidad: cantidad() });
      await mov({ id_insumo: insumo.id_insumo, id_acopio: acopio, tipo_movimiento: 'ENTRADA_COMPRA', cantidad: cantidad(), estado: 'ANULADO', motivo_anulacion: 'x' });
      await mov({ id_insumo: insumo.id_insumo, id_acopio: acopio, tipo_movimiento: 'SALIDA_VENTA', cantidad: cantidad(), estado: 'ANULADO', id_venta: 99 });
    }
  }
  return { oro, poli };
}

test('sumarPor (modelo en memoria): una fila por grupo con el total', async () => {
  const m = new MemoryModel('t', { idCampo: 'id', semilla: [
    { id: 1, a: 'x', b: 'p', n: '10.5', estado: 'V' }, { id: 2, a: 'x', b: 'p', n: 4, estado: 'V' },
    { id: 3, a: 'x', b: 'q', n: 1, estado: 'V' }, { id: 4, a: 'y', b: 'p', n: 100, estado: 'X' },
  ] });
  const r = await m.sumarPor(['a', 'b'], 'n', { estado: 'V' });
  assert.deepEqual(r.sort((p, q) => p.b.localeCompare(q.b)), [{ a: 'x', b: 'p', total: 14.5 }, { a: 'x', b: 'q', total: 1 }]);
  assert.deepEqual(await m.sumarPor(['a'], 'n', { estado: 'nada' }), []);
});

test('inventario: obtener(id) lee solo lo necesario y devuelve EXACTAMENTE lo mismo que el listado completo', async () => {
  await sembrar();
  const listado = await inventarioService.listar(); // recorre todo el inventario (el camino de siempre)
  assert.ok(listado.length > 50);
  for (const esperado of listado) {
    assert.deepEqual(await inventarioService.obtener(esperado.id_movimiento), esperado, `movimiento ${esperado.id_movimiento}`);
  }
  // los que no cuentan (reserva / liberación) y los que no existen siguen dando null
  const todos = await MovimientoInventario.findAll();
  const reserva = todos.find((m) => m.tipo_movimiento === 'RESERVA');
  assert.equal(await inventarioService.obtener(reserva.id_movimiento), null);
  assert.equal(await inventarioService.obtener(999999), null);
  assert.equal(await inventarioService.obtener('abc'), null);
});

test('inventario: existencias del acopio (suma en la base) = la suma de siempre, movimiento por movimiento', async () => {
  const todos = await MovimientoInventario.findAll();
  const insumos = [...new Set(todos.map((m) => m.id_insumo))];
  for (const id_insumo of insumos) {
    for (const id_acopio of [1, 2]) {
      const esperado = todos
        .filter((m) => m.id_insumo === id_insumo && m.id_acopio === id_acopio && m.estado === 'VIGENTE')
        .reduce((s, m) => (ENTRADAS.includes(m.tipo_movimiento) ? s + Number(m.cantidad) : SALIDAS.includes(m.tipo_movimiento) ? s - Number(m.cantidad) : s), 0);
      const real = await inventarioService.existencias(id_insumo, id_acopio);
      assert.ok(Math.abs(real - esperado) < 1e-6, `insumo ${id_insumo} acopio ${id_acopio}: ${real} vs ${esperado}`);
    }
  }
  assert.equal(await inventarioService.existencias(987654, 1), 0); // sin movimientos: 0, no un error
});

test('dashboard: el stock (suma en la base) = el cálculo de siempre sobre todos los movimientos', async () => {
  const todos = await MovimientoInventario.findAll({ estado: 'VIGENTE' });
  const tipoDe = new Map((await Insumo.findAll()).map((i) => [i.id_insumo, i.tipo_insumo]));
  let oro = 0;
  let poli = 0;
  for (const m of todos) {
    const signo = ENTRADAS.includes(m.tipo_movimiento) ? 1 : SALIDAS.includes(m.tipo_movimiento) ? -1 : 0;
    if (!signo) continue;
    if (tipoDe.get(m.id_insumo) === 'ORO') oro += signo * Number(m.cantidad);
    else if (tipoDe.get(m.id_insumo) === 'POLIMETALICO') poli += signo * Number(m.cantidad);
  }
  const { stock } = await dashboardService.resumen();
  assert.equal(stock.oro_g, redondear(oro));
  assert.equal(stock.polimetalicos_gt, redondear(poli));
  assert.notEqual(stock.oro_g, 0);
});
