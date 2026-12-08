const crearModelo = require('./crearModelo');

// Tabla historial_compra (cada cambio de estado de una compra).
module.exports = crearModelo('historial_compra', { idCampo: 'id_historial' });
