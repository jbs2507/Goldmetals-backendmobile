const test = require('node:test');
const assert = require('node:assert/strict');
const crearCacheRefrescante = require('../src/utils/cacheRefrescante');

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

test('con ttl 0 (pruebas) siempre lee de nuevo', async () => {
  let n = 0;
  const c = crearCacheRefrescante(async () => ++n, 0);
  await c.obtener();
  await c.obtener();
  assert.equal(n, 2);
});

test('dentro de la primera mitad no vuelve a leer', async () => {
  let n = 0;
  const c = crearCacheRefrescante(async () => ++n, 200);
  await c.obtener();
  await c.obtener();
  assert.equal(n, 1);
});

test('pasada la mitad responde al instante y renueva por detrás', async () => {
  let valor = 'a';
  const c = crearCacheRefrescante(async () => { const v = valor; await esperar(40); return v; }, 200);
  assert.equal(await c.obtener(), 'a');
  valor = 'b';
  await esperar(130);
  const t0 = Date.now();
  assert.equal(await c.obtener(), 'a');
  assert.ok(Date.now() - t0 < 30);
  await esperar(80);
  assert.equal(await c.obtener(), 'b');
});

test('limpiar descarta una renovación en curso', async () => {
  let valor = 'viejo';
  const c = crearCacheRefrescante(async () => { const v = valor; await esperar(60); return v; }, 200);
  await c.obtener();
  await esperar(120);
  await c.obtener(); // renueva leyendo 'viejo'
  valor = 'nuevo';
  c.limpiar();
  await esperar(80);
  assert.equal(await c.obtener(), 'nuevo');
});

test('un error no se queda guardado', async () => {
  const c = crearCacheRefrescante(async () => { throw new Error('BD caída'); }, 200);
  await assert.rejects(c.obtener());
  let ok = false;
  const c2 = crearCacheRefrescante(async () => { ok = true; return 1; }, 200);
  assert.equal(await c2.obtener(), 1);
  assert.ok(ok);
});
