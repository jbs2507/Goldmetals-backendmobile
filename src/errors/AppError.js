/** Error base de la aplicación: lleva código HTTP y un código legible por el frontend. */
class AppError extends Error {
  constructor(mensaje, statusCode = 500, codigo = 'ERROR_INTERNO', detalles = null) {
    super(mensaje);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.codigo = codigo;
    this.detalles = detalles;
  }
}

module.exports = AppError;
