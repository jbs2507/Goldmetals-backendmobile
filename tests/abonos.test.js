const test = require('node:test');
const assert = require('node:assert/strict');
const { validarAbono } = require('../src/validators/abonoValidator');
const { codigoAbono, codigoPedido } = require('../src/utils/codigoAbono');
const { DUENOS } = require('../src/services/documentoService');

const base = { id_pedido: 3, fecha_abono: '2026-11-01T10:00', valor: 150.5, cuenta_bancaria: 'bancolombia' };

test('un abono válido se normaliza', () => {
  const r = validarAbono(base);
  assert.equal(r.id_pedido, 3);
  assert.equal(r.valor, 150.5);
  assert.equal(r.cuenta_bancaria, 'BANCOLOMBIA');
  assert.match(r.fecha_abono, /^2026-11-01T15:00:00/); // 10:00 de Colombia = 15:00 UTC
});

test('un abono sin pedido, sin valor o con cuenta inválida se rechaza', () => {
  for (const malo of [{ ...base, id_pedido: '' }, { ...base, valor: 0 }, { ...base, valor: 'x' }, { ...base, cuenta_bancaria: 'NEQUI' }]) {
    assert.throws(() => validarAbono(malo));
  }
});

test('la fecha del abono no puede ser futura', () => {
  assert.throws(() => validarAbono({ ...base, fecha_abono: '2999-01-01T10:00' }));
});

test('códigos de abono y de pedido', () => {
  assert.equal(codigoAbono(7), 'ABO-007');
  assert.equal(codigoPedido(12), 'PED-012');
});

test('el comprobante pertenece a un abono (módulo abonos)', () => {
  assert.equal(DUENOS.abono.campo, 'id_pago'); // el comprobante sigue colgando del pago (pagos_pedido)
  assert.equal(DUENOS.abono.modulo, 'abonos');
  assert.equal(DUENOS.pago, undefined);
});

test('el método de pago admite transferencia y efectivo', () => {
  assert.equal(validarAbono(base).metodo_pago, 'TRANSFERENCIA');
  assert.equal(validarAbono({ ...base, metodo_pago: 'transferencia' }).metodo_pago, 'TRANSFERENCIA');
  const efectivo = validarAbono({ ...base, metodo_pago: 'EFECTIVO', cuenta_bancaria: '' });
  assert.equal(efectivo.metodo_pago, 'EFECTIVO');
  assert.equal(efectivo.cuenta_bancaria, null);
  assert.throws(() => validarAbono({ ...base, metodo_pago: 'CHEQUE' }));
  assert.throws(() => validarAbono({ ...base, metodo_pago: 'TRANSFERENCIA', cuenta_bancaria: '' }));
});

test('el pago del pedido también lleva el método de pago', () => {
  const { validarPedido } = require('../src/validators/pedidoValidator');
  const pedido = {
    id_cliente: 1, id_acopio: 1, fecha_pedido: '2026-11-01T10:00', moneda: 'COP', valor_total: 1000,
    detalles: [{ id_insumo: 1, detalle_producto: 'Lingote', cantidad: 1, precio_unitario: 1000 }],
    pagos: [{ fecha_pago: '2026-11-01T10:00', valor: 900, cuenta_bancaria: 'DAVIVIENDA' }],
  };
  assert.equal(validarPedido(pedido).pagos[0].metodo_pago, 'TRANSFERENCIA');
  assert.throws(() => validarPedido({ ...pedido, pagos: [{ ...pedido.pagos[0], metodo_pago: 'CHEQUE' }] }));

  const pagoEfectivo = validarPedido({
    ...pedido,
    pagos: [{ fecha_pago: '2026-11-01T10:00', valor: 900, metodo_pago: 'EFECTIVO' }],
  }).pagos[0];
  assert.equal(pagoEfectivo.metodo_pago, 'EFECTIVO');
  assert.equal(pagoEfectivo.cuenta_bancaria, null);
});
