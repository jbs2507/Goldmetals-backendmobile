const crearModelo = require('./crearModelo');

// Tabla ordenes_produccion (orden de producción de cada producto del pedido).
module.exports = crearModelo('ordenes_produccion', { idCampo: 'id_orden_produccion' });
