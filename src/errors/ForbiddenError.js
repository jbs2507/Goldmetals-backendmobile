const AppError = require('./AppError');

class ForbiddenError extends AppError {
  constructor(mensaje = 'No tienes permiso para esta acción', detalles = null) {
    super(mensaje, 403, 'PROHIBIDO', detalles);
  }
}

module.exports = ForbiddenError;
