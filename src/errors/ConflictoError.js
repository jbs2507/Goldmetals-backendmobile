const AppError = require('./AppError');

class ConflictoError extends AppError {
  constructor(mensaje = 'La operación entra en conflicto con el estado actual', detalles = null) {
    super(mensaje, 409, 'CONFLICTO', detalles);
  }
}

module.exports = ConflictoError;
