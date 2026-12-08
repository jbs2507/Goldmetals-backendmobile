const AppError = require('./AppError');

class ValidationError extends AppError {
  constructor(mensaje = 'Datos inválidos', detalles = null) {
    super(mensaje, 400, 'VALIDACION', detalles);
  }
}

module.exports = ValidationError;
