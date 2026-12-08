const crearModelo = require('./crearModelo');

// Tabla proveedores.
module.exports = crearModelo('proveedores', { idCampo: 'id_proveedor' });
