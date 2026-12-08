process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { firmarToken, verificarToken } = require('../src/utils/jwtUtils');
const { UnauthorizedError } = require('../src/errors');
const { jwtSecret } = require('../src/config/auth');

test('firmar y verificar devuelve el mismo contenido', () => {
  const token = firmarToken({ sub: 7, rol: 'Contador' });
  const datos = verificarToken(token);
  assert.equal(datos.sub, 7);
  assert.equal(datos.rol, 'Contador');
  assert.ok(datos.exp > datos.iat);
});

test('"recordar" da un token más duradero', () => {
  const normal = verificarToken(firmarToken({ sub: 1 }));
  const largo = verificarToken(firmarToken({ sub: 1 }, { recordar: true }));
  assert.ok(largo.exp - largo.iat > normal.exp - normal.iat);
});

test('un token vencido responde que la sesión expiró', () => {
  const vencido = jwt.sign({ sub: 1 }, jwtSecret, { expiresIn: -10 });
  assert.throws(() => verificarToken(vencido), (e) => e instanceof UnauthorizedError && /expiró/.test(e.message));
});

test('un token firmado con otro secreto o basura se rechaza', () => {
  const ajeno = jwt.sign({ sub: 1 }, 'otro-secreto', { expiresIn: '1h' });
  assert.throws(() => verificarToken(ajeno), UnauthorizedError);
  assert.throws(() => verificarToken('basura'), UnauthorizedError);
});

test('un token sin firma (alg none) se rechaza', () => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const sinFirma = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: 1, exp: 9999999999 })}.`;
  assert.throws(() => verificarToken(sinFirma), UnauthorizedError);
});
