const crearModelo = require('./crearModelo');

// Tabla empleados.
module.exports = crearModelo('empleados', { idCampo: 'id_empleado' });
