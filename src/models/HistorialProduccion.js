const crearModelo = require('./crearModelo');

// Tabla historial_produccion (rastro de estados de la producción).
module.exports = crearModelo('historial_produccion', { idCampo: 'id_historial' });
