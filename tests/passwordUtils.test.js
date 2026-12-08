process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert/strict');
const { hashPassword, compararPassword } = require('../src/utils/passwordUtils');

test('el hash no es la contraseña y dos hashes de la misma contraseña son distintos', async () => {
  const a = await hashPassword('Clave12345');
  const b = await hashPassword('Clave12345');
  assert.notEqual(a, 'Clave12345');
  assert.notEqual(a, b);
});

test('compara bien: acepta la correcta y rechaza la incorrecta', async () => {
  const hash = await hashPassword('Clave12345');
  assert.equal(await compararPassword('Clave12345', hash), true);
  assert.equal(await compararPassword('clave12345', hash), false);
});
