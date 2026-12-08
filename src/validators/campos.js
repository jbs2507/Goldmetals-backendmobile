const { esContrasenaComun } = require('./contrasenasComunes');
const { ValidationError } = require('../errors');
const { maxBytesContrasena } = require('../config/auth');

const RE_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RE_TEL = /^[0-9]{7,15}$/;
const ESTADOS = ['ACTIVO', 'INACTIVO'];

/** Acumula errores de campo y los lanza juntos como un solo ValidationError (400). */
class Errores {
  constructor() {
    this.lista = [];
  }

  agregar(campo, mensaje) {
    this.lista.push({ campo, mensaje });
  }

  lanzar() {
    if (this.lista.length) throw new ValidationError('Hay datos inválidos', this.lista);
  }
}

const texto = (valor) => (typeof valor === 'string' ? valor.trim() : '');

function validarNombre(e, valor, campo = 'nombre_completo') {
  const t = texto(valor);
  if (t.length < 3) e.agregar(campo, 'Escribe el nombre completo (mínimo 3 caracteres)');
  else if (t.length > 150) e.agregar(campo, 'El nombre no puede superar 150 caracteres');
  return t;
}

function validarCorreo(e, valor, campo = 'correo') {
  const t = texto(valor).toLowerCase();
  if (!t) e.agregar(campo, 'Ingresa el correo');
  else if (!RE_CORREO.test(t)) e.agregar(campo, 'El correo no es válido');
  else if (t.length > 150) e.agregar(campo, 'El correo no puede superar 150 caracteres');
  return t;
}

/** El teléfono es opcional: vacío = sin teléfono. */
function validarTelefono(e, valor, campo = 'telefono') {
  const t = texto(valor);
  if (t && !RE_TEL.test(t)) e.agregar(campo, 'Solo números, entre 7 y 15 dígitos');
  return t;
}

function validarContrasena(e, valor, campo = 'contrasena') {
  if (typeof valor !== 'string' || valor.length < 8) e.agregar(campo, 'Mínimo 8 caracteres');
  else if (Buffer.byteLength(valor) > maxBytesContrasena) {
    e.agregar(campo, `La contraseña no puede superar ${maxBytesContrasena} caracteres`);
  } else if (!/\p{L}/u.test(valor) || !/\d/.test(valor)) {
    e.agregar(campo, 'Debe incluir al menos una letra y un número'); // misma regla que la web
  } else if (esContrasenaComun(valor)) {
    e.agregar(campo, 'Esa contraseña es demasiado común. Elige otra más difícil de adivinar');
  }
  return valor;
}

function validarEstado(e, valor, campo = 'estado') {
  if (!ESTADOS.includes(valor)) e.agregar(campo, 'El estado debe ser ACTIVO o INACTIVO');
  return valor;
}

/** Convierte el id de la URL en entero positivo o lanza 400. */
function parseId(valor) {
  const n = Number(valor);
  if (!Number.isInteger(n) || n <= 0) {
    throw new ValidationError('Identificador inválido', [{ campo: 'id', mensaje: 'Debe ser un número entero positivo' }]);
  }
  return n;
}

module.exports = {
  Errores, texto, RE_CORREO, RE_TEL, ESTADOS,
  validarNombre, validarCorreo, validarTelefono, validarContrasena, validarEstado, parseId,
};
