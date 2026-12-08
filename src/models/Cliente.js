const crearModelo = require('./crearModelo');

// Tabla clientes.
module.exports = crearModelo('clientes', { idCampo: 'id_cliente' });
