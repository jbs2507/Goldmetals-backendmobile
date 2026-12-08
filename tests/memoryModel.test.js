const test = require('node:test');
const assert = require('node:assert/strict');
const MemoryModel = require('../src/models/MemoryModel');
const { ci, ne } = require('../src/models/criterios');
const { NotFoundError } = require('../src/errors');

// MemoryModel es el doble de PgModel que usan las pruebas automáticas (no hay base de datos en las pruebas).
const nuevo = () =>
  new MemoryModel('clientes', {
    idCampo: 'id_cliente',
    semilla: [{ id_cliente: 1, nombre: 'A' }, { id_cliente: 2, nombre: 'B' }],
  });

test('crea con id autoincremental a partir de la semilla', async () => {
  const m = nuevo();
  assert.equal((await m.create({ nombre: 'C' })).id_cliente, 3);
  assert.equal((await m.create({ nombre: 'D' })).id_cliente, 4);
  assert.equal(await m.count(), 4);
});

test('findById acepta id numérico o texto y devuelve null si no existe', async () => {
  const m = nuevo();
  assert.equal((await m.findById('2')).nombre, 'B');
  assert.equal(await m.findById(99), null);
});

test('devuelve copias: modificar el resultado no altera lo guardado', async () => {
  const m = nuevo();
  const fila = await m.findById(1);
  fila.nombre = 'HACKEADO';
  assert.equal((await m.findById(1)).nombre, 'A');
});

test('update cambia campos pero nunca el id', async () => {
  const m = nuevo();
  const r = await m.update(1, { nombre: 'Z', id_cliente: 500 });
  assert.equal(r.nombre, 'Z');
  assert.equal(r.id_cliente, 1);
});

test('update y remove de un registro inexistente lanzan NotFoundError', async () => {
  await assert.rejects(nuevo().update(99, {}), NotFoundError);
  await assert.rejects(nuevo().remove(99), NotFoundError);
});

test('remove y removeWhere borran; los ids no se reutilizan', async () => {
  const m = nuevo();
  await m.remove(2);
  assert.equal(await m.count(), 1);
  assert.equal((await m.create({ nombre: 'C' })).id_cliente, 3);
  await m.create({ nombre: 'C' });
  assert.equal(await m.removeWhere({ nombre: 'C' }), 2);
  assert.equal(await m.count(), 1);
});

test('findAll filtra por campos y reset vuelve a la semilla', async () => {
  const m = nuevo();
  await m.create({ nombre: 'B' });
  assert.equal((await m.findAll({ nombre: 'B' })).length, 2);
  m.reset();
  assert.equal(await m.count(), 2);
});

test('ci() ignora mayúsculas y espacios; ne() excluye un valor', async () => {
  const m = nuevo();
  assert.equal((await m.findOne({ nombre: ci('  b ') })).id_cliente, 2);
  assert.equal(await m.findOne({ nombre: ci('b'), id_cliente: ne(2) }), null);
  assert.equal((await m.findAll({ id_cliente: ne(1) })).length, 1);
});
