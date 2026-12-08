const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarServidor } = require('./helpers');

let s;
let admin;
test.before(async () => {
  s = await iniciarServidor();
  admin = await s.loginAdmin();
});
test.after(() => s.cerrar());

const pedir = async (ruta) => {
  const r = await fetch(s.base + ruta, { headers: { Authorization: `Bearer ${admin}` } });
  return { status: r.status, cuerpo: await r.json(), cab: r.headers };
};

test('sin limite el listado llega completo y sin cabeceras de paginación', async () => {
  const r = await pedir('/api/catalogos/acopios');
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.cuerpo) && r.cuerpo.length >= 1);
  assert.equal(r.cab.get('x-total-count'), null);
});

test('con limite y pagina responde solo esa página y el total', async () => {
  const todos = (await pedir('/api/roles')).cuerpo;
  assert.ok(todos.length >= 2);
  const p1 = await pedir('/api/roles?limite=1&pagina=1');
  const p2 = await pedir('/api/roles?limite=1&pagina=2');
  assert.equal(p1.cuerpo.length, 1);
  assert.equal(p1.cab.get('x-total-count'), String(todos.length));
  assert.equal(p1.cab.get('x-limite'), '1');
  assert.equal(p2.cab.get('x-pagina'), '2');
  assert.deepEqual(p1.cuerpo[0], todos[0]);
  assert.deepEqual(p2.cuerpo[0], todos[1]);
});

test('un limite exagerado o inválido se acota', async () => {
  const r = await pedir('/api/roles?limite=999999&pagina=-4');
  assert.equal(r.status, 200);
  assert.equal(r.cab.get('x-limite'), '500');
  assert.equal(r.cab.get('x-pagina'), '1');
});
