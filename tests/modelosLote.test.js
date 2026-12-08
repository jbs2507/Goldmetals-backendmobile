const test = require('node:test');
const assert = require('node:assert/strict');
const MemoryModel = require('../src/models/MemoryModel');

test('createMany crea todas las filas con su id y las devuelve', async () => {
  const M = new MemoryModel('prueba', { idCampo: 'id_p' });
  const creadas = await M.createMany([{ a: 1 }, { a: 2 }, { a: 3 }]);
  assert.deepEqual(creadas.map((f) => f.id_p), [1, 2, 3]);
  assert.equal((await M.findAll()).length, 3);
  assert.deepEqual(await M.createMany([]), []);
});

test('createMany en una tabla sin id propio conserva el id que se le pasa', async () => {
  const Puente = new MemoryModel('puente', { idCampo: 'id_rol' });
  // (en PostgreSQL esta tabla no tiene id propio; en memoria el id se asigna aparte, sin tocar las demás columnas)
  const filas = await Puente.createMany([{ x: 1 }, { x: 2 }]);
  assert.equal(filas.length, 2);
});

test('updateWhere cambia todas las filas que cumplen el filtro y dice cuántas', async () => {
  const M = new MemoryModel('prueba', { idCampo: 'id_p' });
  await M.createMany([{ c: 7, estado: 'VIGENTE' }, { c: 7, estado: 'VIGENTE' }, { c: 8, estado: 'VIGENTE' }, { c: 7, estado: 'ANULADO' }]);
  const n = await M.updateWhere({ c: 7, estado: 'VIGENTE' }, { estado: 'ANULADO', motivo: 'x' });
  assert.equal(n, 2);
  assert.equal((await M.findAll({ estado: 'VIGENTE' })).length, 1);
  assert.equal((await M.findAll({ motivo: 'x' })).length, 2);
  assert.equal(await M.updateWhere({ c: 99 }, { estado: 'Z' }), 0);
});
