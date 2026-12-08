const test = require('node:test');
const assert = require('node:assert/strict');
const { hoyISO } = require('../src/utils/fechaUtils');
const { validarCompra } = require('../src/validators/compraValidator');
const { validarVenta } = require('../src/validators/ventaValidator');
const { validarPedido } = require('../src/validators/pedidoValidator');
const { validarEmpleado } = require('../src/validators/empleadoValidator');

// Regla: las fechas de registro van de hoy hacia atrás (ayer sí, mañana no).
const sumarDias = (iso, n) => {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
};
const hoy = hoyISO();
const ayer = sumarDias(hoy, -1);
const manana = sumarDias(hoy, 1);

// Devuelve los campos con error (o [] si el validador no lanzó nada).
const camposConError = (fn) => {
  try {
    fn();
    return [];
  } catch (err) {
    return (err.detalles || err.errores || err.lista || []).map((x) => x.campo);
  }
};

test('compras: se puede registrar con la fecha de ayer o de hoy, no con la de mañana', () => {
  const con = (fecha) => camposConError(() => validarCompra({ fecha_compra: fecha }));
  assert.ok(!con(ayer).includes('fecha_compra'));
  assert.ok(!con(hoy).includes('fecha_compra'));
  assert.ok(con(manana).includes('fecha_compra'));
});

test('ventas: se puede registrar con la fecha de ayer o de hoy, no con la de mañana', () => {
  const con = (fecha) => camposConError(() => validarVenta({ fecha_venta: fecha }));
  assert.ok(!con(ayer).includes('fecha_venta'));
  assert.ok(!con(hoy).includes('fecha_venta'));
  assert.ok(con(manana).includes('fecha_venta'));
});

test('pedidos: se puede registrar con la fecha de ayer, no con la de mañana', () => {
  const con = (fecha) => camposConError(() => validarPedido({ fecha_pedido: `${fecha}T10:00` }));
  assert.ok(!con(ayer).includes('fecha_pedido'));
  assert.ok(con(manana).includes('fecha_pedido'));
});

test('empleados: el ingreso puede ser de ayer, no de mañana', () => {
  const con = (fecha) => camposConError(() => validarEmpleado({ fecha_ingreso: fecha }));
  assert.ok(!con(ayer).includes('fecha_ingreso'));
  assert.ok(con(manana).includes('fecha_ingreso'));
});
