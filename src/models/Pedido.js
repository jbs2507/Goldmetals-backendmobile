const crearModelo = require('./crearModelo');

// Tabla pedidos (encabezado del pedido).
module.exports = crearModelo('pedidos', { idCampo: 'id_pedido' });
