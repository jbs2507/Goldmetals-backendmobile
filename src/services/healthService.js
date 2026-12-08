const env = require('../config/env');
const { query } = require('../config/db');

/** Estado del servicio (sirve para saber que la API y la base de datos están arriba). */
async function obtenerEstado() {
  let baseDeDatos = env.DB_MODE;
  if (env.DB_MODE === 'postgres') {
    try {
      await query('SELECT 1');
      baseDeDatos = 'postgres: conectada';
    } catch (e) {
      baseDeDatos = 'postgres: sin conexión';
    }
  }
  return {
    estado: 'ok',
    servicio: 'goldmetals-backend',
    entorno: env.NODE_ENV,
    baseDeDatos,
    fecha: new Date().toISOString(),
    uptimeSegundos: Math.round(process.uptime()),
  };
}

module.exports = { obtenerEstado };
