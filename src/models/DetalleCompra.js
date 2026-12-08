const crearModelo = require('./crearModelo');

// Tabla detalles_compra (insumo, peso, ley y precio de cada línea de la compra).
module.exports = crearModelo('detalles_compra', { idCampo: 'id_detalle_compra' });
