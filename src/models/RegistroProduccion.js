const crearModelo = require('./crearModelo');

// Tabla registros_produccion (lo que se produjo en cada orden).
module.exports = crearModelo('registros_produccion', { idCampo: 'id_registro' });
