const env = require('../config/env');
const MemoryModel = require('./MemoryModel');
const PgModel = require('./PgModel');

/**
 * Crea el modelo de una tabla. La API usa PostgreSQL; solo las pruebas automáticas usan datos en memoria.
 * sinId: tablas puente (rol_permiso...) que no tienen una columna id propia.
 */
function crearModelo(tabla, { idCampo, semilla = [], sinId = false }) {
  if (env.DB_MODE === 'postgres') return new PgModel(tabla, { idCampo: sinId ? null : idCampo });
  return new MemoryModel(tabla, { idCampo: sinId ? 'id' : idCampo, semilla });
}

module.exports = crearModelo;
