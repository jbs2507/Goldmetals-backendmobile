const AppError = require('./AppError');

class DuplicadoError extends AppError {
  constructor(mensaje = 'El registro ya existe', detalles = null) {
    super(mensaje, 409, 'DUPLICADO', detalles);
  }
}

module.exports = DuplicadoError;
