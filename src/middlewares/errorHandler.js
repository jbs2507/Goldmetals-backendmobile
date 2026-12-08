const env = require('../config/env');
const { AppError, NotFoundError } = require('../errors');

/** Para cualquier ruta que no exista. */
function notFound(req, res, next) {
  next(new NotFoundError(`Ruta no encontrada: ${req.method} ${req.originalUrl}`));
}

/** Manejo central de errores: todas las respuestas de error tienen el mismo formato. */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  // JSON mal formado en el cuerpo de la petición
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: { codigo: 'JSON_INVALIDO', mensaje: 'El cuerpo de la petición no es un JSON válido', detalles: null },
    });
  }

  // Archivo más grande de lo permitido (lo corta el lector del cuerpo antes de llegar al controller)
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({
      error: { codigo: 'ARCHIVO_MUY_GRANDE', mensaje: 'El archivo no puede superar 5 MB', detalles: [{ campo: 'archivo', mensaje: 'El archivo no puede superar 5 MB' }] },
    });
  }

  if (err instanceof AppError) {
    if (err.reintentarEnSeg > 0) res.set('Retry-After', String(err.reintentarEnSeg));
    return res.status(err.statusCode).json({
      error: { codigo: err.codigo, mensaje: err.message, detalles: err.detalles },
    });
  }

  // Error inesperado: se registra y no se expone el detalle en producción.
  console.error('[error]', err);
  return res.status(500).json({
    error: {
      codigo: 'ERROR_INTERNO',
      mensaje: env.NODE_ENV === 'production' ? 'Error interno del servidor' : String((err && err.message) || err),
      detalles: null,
    },
  });
}

module.exports = { notFound, errorHandler };
