process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert/strict');
const { validarActualizar } = require('../src/validators/usuarioValidator');
const { parseId } = require('../src/validators/campos');
const { ValidationError } = require('../src/errors');

test('actualizar solo valida y devuelve lo que llegó; ignora campos desconocidos (como la contraseña)', () => {
  const d = validarActualizar({ nombre_completo: 'Ana Pérez', contrasena: 'NoSeCambiaAqui1', admin: true });
  assert.deepEqual(d, { nombre_completo: 'Ana Pérez' });
});

test('parseId acepta enteros positivos y rechaza el resto', () => {
  assert.equal(parseId('12'), 12);
  for (const malo of ['abc', '0', '-3', '1.5', '']) assert.throws(() => parseId(malo), ValidationError);
});
