const AppError = require('./AppError');

/** 429: demasiados intentos. reintentarEnSeg se manda también en la cabecera Retry-After. */
class TooManyRequestsError extends AppError {
  constructor(mensaje = 'Demasiados intentos. Espera un momento e intenta de nuevo.', reintentarEnSeg = 0) {
    super(mensaje, 429, 'DEMASIADOS_INTENTOS');
    this.reintentarEnSeg = reintentarEnSeg;
  }
}

module.exports = TooManyRequestsError;
