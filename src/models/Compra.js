const crearModelo = require('./crearModelo');

// Tabla compras (encabezado: proveedor, acopio, moneda, estado y valor total).
module.exports = crearModelo('compras', { idCampo: 'id_compra' });
