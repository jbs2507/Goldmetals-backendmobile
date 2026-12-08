const test = require('node:test');
const assert = require('node:assert/strict');
const { errorHandler, notFound } = require('../src/middlewares/errorHandler');
const { NotFoundError, ValidationError, DuplicadoError, ForbiddenError, UnauthorizedError } = require('../src/errors');

function respuestaFalsa() {
  const r = { codigo: null, cuerpo: null };
  r.status = (c) => { r.codigo = c; return r; };
  r.json = (b) => { r.cuerpo = b; return r; };
  return r;
}

test('cada error personalizado responde con su código HTTP y el mismo formato', () => {
  const casos = [
    [new NotFoundError('x'), 404, 'NO_ENCONTRADO'],
    [new ValidationError('x', [{ campo: 'correo' }]), 400, 'VALIDACION'],
    [new DuplicadoError('x'), 409, 'DUPLICADO'],
    [new UnauthorizedError(), 401, 'NO_AUTORIZADO'],
    [new ForbiddenError(), 403, 'PROHIBIDO'],
  ];
  for (const [error, status, codigo] of casos) {
    const res = respuestaFalsa();
    errorHandler(error, {}, res, () => {});
    assert.equal(res.codigo, status);
    assert.equal(res.cuerpo.error.codigo, codigo);
    assert.ok('mensaje' in res.cuerpo.error && 'detalles' in res.cuerpo.error);
  }
});

test('ValidationError conserva los detalles', () => {
  const res = respuestaFalsa();
  errorHandler(new ValidationError('mal', [{ campo: 'correo' }]), {}, res, () => {});
  assert.deepEqual(res.cuerpo.error.detalles, [{ campo: 'correo' }]);
});

test('un error inesperado responde 500 sin romper el servidor', () => {
  const original = console.error;
  console.error = () => {};
  const res = respuestaFalsa();
  errorHandler(new Error('boom'), {}, res, () => {});
  console.error = original;
  assert.equal(res.codigo, 500);
  assert.equal(res.cuerpo.error.codigo, 'ERROR_INTERNO');
});

test('JSON mal formado responde 400', () => {
  const res = respuestaFalsa();
  errorHandler({ type: 'entity.parse.failed' }, {}, res, () => {});
  assert.equal(res.codigo, 400);
  assert.equal(res.cuerpo.error.codigo, 'JSON_INVALIDO');
});

test('notFound pasa un NotFoundError al errorHandler', () => {
  let recibido;
  notFound({ method: 'GET', originalUrl: '/api/nada' }, {}, (e) => { recibido = e; });
  assert.ok(recibido instanceof NotFoundError);
  assert.match(recibido.message, /GET \/api\/nada/);
});
