const test = require('node:test');
const assert = require('node:assert/strict');
const { hoyISO, sumarMeses } = require('../src/utils/fechaUtils');

test('hoyISO usa la hora de Colombia, no la UTC', () => {
  // 2026-09-21 02:00 UTC = 2026-09-20 21:00 en Colombia (UTC-5)
  assert.equal(hoyISO(new Date('2026-09-21T02:00:00Z')), '2026-09-20');
  assert.equal(hoyISO(new Date('2026-09-21T06:00:00Z')), '2026-09-21');
});

test('sumarMeses: caso normal (fecha de entrega = pedido + 1 mes)', () => {
  assert.equal(sumarMeses('2026-09-20', 1), '2026-10-20');
  assert.equal(sumarMeses('2026-12-15', 1), '2027-01-15');
});

test('sumarMeses: ajusta al último día del mes destino', () => {
  assert.equal(sumarMeses('2026-01-31', 1), '2026-02-28');
  assert.equal(sumarMeses('2028-01-31', 1), '2028-02-29');
  assert.equal(sumarMeses('2026-03-31', 1), '2026-04-30');
});

test('sumarMeses: varios meses y negativos', () => {
  assert.equal(sumarMeses('2026-11-10', 3), '2027-02-10');
  assert.equal(sumarMeses('2026-01-10', -1), '2025-12-10');
});
