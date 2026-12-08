const crearModelo = require('./crearModelo');

// Tabla pagos_pedido (pagos del pedido).
module.exports = crearModelo('pagos_pedido', { idCampo: 'id_pago' });
