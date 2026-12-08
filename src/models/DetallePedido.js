const crearModelo = require('./crearModelo');

// Tabla detalles_pedido (productos del pedido).
module.exports = crearModelo('detalles_pedido', { idCampo: 'id_detalle_pedido' });
