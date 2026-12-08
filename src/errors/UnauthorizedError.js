const AppError = require('./AppError');

class UnauthorizedError extends AppError {
  constructor(mensaje = 'Debes iniciar sesión', detalles = null) {
    super(mensaje, 401, 'NO_AUTORIZADO', detalles);
  }
}

module.exports = UnauthorizedError;
