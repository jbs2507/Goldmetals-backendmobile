const AppError = require('./AppError');

class NotFoundError extends AppError {
  constructor(mensaje = 'Recurso no encontrado', detalles = null) {
    super(mensaje, 404, 'NO_ENCONTRADO', detalles);
  }
}

module.exports = NotFoundError;
