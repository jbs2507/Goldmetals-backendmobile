const test = require('node:test');
const assert = require('node:assert/strict');

// La caché viene apagada en NODE_ENV=test; aquí se enciende a propósito.
process.env.AUTH_CACHE_TTL_MS = '200';
const cache = require('../src/utils/cacheContexto');

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

test('peticiones simultáneas del mismo usuario comparten una sola consulta', async () => {
  cache.limpiar();
  let consultas = 0;
  const cargar = async () => { consultas++; await esperar(30); return { id: 1 }; };
  await Promise.all([cache.obtener(1, cargar), cache.obtener(1, cargar), cache.obtener(1, cargar)]);
  assert.equal(consultas, 1);
});

test('dentro del TTL no vuelve a consultar y al vencer sí', async () => {
  cache.limpiar();
  let consultas = 0;
  const cargar = async () => ++consultas;
  await cache.obtener(2, cargar);
  await cache.obtener(2, cargar);
  assert.equal(consultas, 1);
  await esperar(250);
  await cache.obtener(2, cargar);
  assert.equal(consultas, 2);
});

test('invalidar fuerza a leer de nuevo (cambio de contraseña)', async () => {
  cache.limpiar();
  let v = 'vieja';
  const cargar = async () => v;
  assert.equal(await cache.obtener(3, cargar), 'vieja');
  v = 'nueva';
  assert.equal(await cache.obtener(3, cargar), 'vieja'); // aún en caché
  cache.invalidar(3);
  assert.equal(await cache.obtener(3, cargar), 'nueva');
});

test('un error no se queda guardado', async () => {
  cache.limpiar();
  await assert.rejects(cache.obtener(4, async () => { throw new Error('BD caída'); }));
  assert.equal(await cache.obtener(4, async () => 'ok'), 'ok');
});

test('pasada la mitad de su vida se renueva por detrás sin hacer esperar a nadie', async () => {
  cache.limpiar();
  let v = 'primero';
  let consultas = 0;
  const cargar = async () => { consultas++; await esperar(40); return v; };
  assert.equal(await cache.obtener(5, cargar), 'primero');
  v = 'segundo';
  await esperar(130); // más de la mitad del TTL (200 ms), todavía vigente
  const t0 = Date.now();
  assert.equal(await cache.obtener(5, cargar), 'primero'); // responde al instante con lo guardado
  assert.ok(Date.now() - t0 < 30, 'no debe esperar la consulta');
  await esperar(80); // la renovación terminó
  assert.equal(await cache.obtener(5, cargar), 'segundo');
  assert.equal(consultas, 2);
});

test('invalidar mientras se renueva descarta el dato que venía en camino', async () => {
  cache.limpiar();
  let v = 'viejo';
  const cargar = async () => { const dato = v; await esperar(60); return dato; };
  await cache.obtener(6, cargar);
  await esperar(120);
  await cache.obtener(6, cargar); // dispara la renovación (leerá 'viejo')
  v = 'nuevo';
  cache.invalidar(6);
  await esperar(80); // termina la renovación vieja: no debe guardarse
  assert.equal(await cache.obtener(6, cargar), 'nuevo');
});
