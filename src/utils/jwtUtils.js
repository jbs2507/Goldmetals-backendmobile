const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const { jwtSecret, jwtExpiresIn, jwtExpiresInRecordar } = require('../config/auth');
const { UnauthorizedError } = require('../errors');

const ALGORITMO = 'HS256';

/** Crea el token de sesión. Con "recordar" dura más. */
function firmarToken(payload, { recordar = false } = {}) {
  return jwt.sign(payload, jwtSecret, {
    algorithm: ALGORITMO,
    expiresIn: recordar ? jwtExpiresInRecordar : jwtExpiresIn,
  });
}

/**
 * "Huella" de la contraseña guardada: va dentro del token. Si la contraseña cambia (la cambió el usuario,
 * la recuperó por correo o se la restableció el administrador), la huella cambia y TODOS los tokens
 * anteriores dejan de servir, en cualquier dispositivo. Del hash no se puede sacar la contraseña.
 */
function huellaContrasena(hash) {
  return crypto.createHash('sha256').update(String(hash ?? '')).digest('hex').slice(0, 16);
}

/** Firma un token nuevo que vence en el mismo momento que otro (exp en segundos, como lo trae el token): mantiene la duración de la sesión. */
function firmarTokenConVencimiento(payload, exp) {
  const segundos = Math.max(60, exp - Math.floor(Date.now() / 1000));
  return jwt.sign(payload, jwtSecret, { algorithm: ALGORITMO, expiresIn: segundos });
}

/** Verifica el token; si no sirve, lanza UnauthorizedError (401). */
function verificarToken(token) {
  try {
    return jwt.verify(token, jwtSecret, { algorithms: [ALGORITMO] });
  } catch (e) {
    if (e && e.name === 'TokenExpiredError') {
      throw new UnauthorizedError('Tu sesión expiró. Inicia sesión de nuevo.');
    }
    throw new UnauthorizedError('Token inválido');
  }
}

module.exports = { firmarToken, firmarTokenConVencimiento, verificarToken, huellaContrasena };
