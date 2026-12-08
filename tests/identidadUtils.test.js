const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizar, conflictoIdentidad } = require('../src/utils/identidadUtils');

const otros = [
  { nombre: 'María Pérez', correo: 'maria@mm.com', origen: 'usuario' },
  { nombre: 'Juan Gómez', correo: 'juan@mm.com', origen: 'empleado' },
  { nombre: 'Sin Correo', correo: null, origen: 'empleado' },
];

test('normalizar ignora mayúsculas, tildes y espacios de más', () => {
  assert.equal(normalizar('  MARÍA   Pérez '), 'maria perez');
});

test('mismo correo con otro nombre: choque en el correo', () => {
  const r = conflictoIdentidad({ nombre: 'Pedro Ruiz', correo: 'MARIA@mm.com' }, otros);
  assert.equal(r.campo, 'correo');
  assert.match(r.mensaje, /María Pérez/);
});

test('mismo correo y mismo nombre: ya está registrada', () => {
  const r = conflictoIdentidad({ nombre: 'maria perez', correo: 'maria@mm.com' }, otros);
  assert.equal(r.campo, 'correo');
  assert.match(r.mensaje, /ya está registrada/);
});

test('mismo nombre con otro correo: choque en el nombre', () => {
  const r = conflictoIdentidad({ nombre: 'Juan  Gómez', correo: 'otro@mm.com' }, otros);
  assert.equal(r.campo, 'nombre_completo');
  assert.match(r.mensaje, /juan@mm\.com/);
});

test('sin correo no hay nada que comparar; nombre repetido sin correo del otro no choca', () => {
  assert.equal(conflictoIdentidad({ nombre: 'María Pérez', correo: '' }, otros), null);
  assert.equal(conflictoIdentidad({ nombre: 'Sin Correo', correo: 'nuevo@mm.com' }, otros), null);
});

test('persona nueva: sin choques', () => {
  assert.equal(conflictoIdentidad({ nombre: 'Ana Ríos', correo: 'ana@mm.com' }, otros), null);
});
