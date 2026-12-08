const crearModelo = require('./crearModelo');

// Tabla historial_venta (cada cambio de estado de una venta).
module.exports = crearModelo('historial_venta', { idCampo: 'id_historial' });
