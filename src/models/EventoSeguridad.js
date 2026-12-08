const crearModelo = require('./crearModelo');

// Tabla eventos_seguridad: registro de lo importante para la seguridad (ingresos, bloqueos, cambios de contraseña...).
module.exports = crearModelo('eventos_seguridad', { idCampo: 'id_evento' });
