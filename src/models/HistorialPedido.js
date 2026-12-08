const crearModelo = require('./crearModelo');

// Tabla historial_pedido (rastro de estados del pedido).
module.exports = crearModelo('historial_pedido', { idCampo: 'id_historial' });
