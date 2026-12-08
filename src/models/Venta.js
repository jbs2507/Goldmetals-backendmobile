const crearModelo = require('./crearModelo');

// Tabla ventas (venta directa de oro o venta de un pedido: cliente, acopio, material, cantidad, precio, destino y transporte).
module.exports = crearModelo('ventas', { idCampo: 'id_venta' });
