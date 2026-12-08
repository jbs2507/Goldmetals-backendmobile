const crearModelo = require('./crearModelo');

// Tabla movimientos_inventario (entradas y salidas de insumos por acopio).
module.exports = crearModelo('movimientos_inventario', { idCampo: 'id_movimiento' });
