// Prueba de integración: necesita las dependencias instaladas (npm install).
const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarServidor } = require('./helpers');

let s;
test.before(async () => { s = await iniciarServidor(); });
test.after(() => s.cerrar());

test('GET /api/health responde ok', async () => {
  const r = await s.api('GET', '/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.cuerpo.estado, 'ok');
  assert.equal(r.cuerpo.servicio, 'goldmetals-backend');
});

test('una ruta inexistente responde 404 con el formato de error', async () => {
  const r = await s.api('GET', '/api/nada');
  assert.equal(r.status, 404);
  assert.equal(r.cuerpo.error.codigo, 'NO_ENCONTRADO');
});

test('un JSON mal formado responde 400 con el formato de error', async () => {
  const r = await fetch(`${s.base}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{malo',
  });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error.codigo, 'JSON_INVALIDO');
});
