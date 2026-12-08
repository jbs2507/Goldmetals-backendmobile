const crearModelo = require('./crearModelo');
const semillas = require('./semillas');

// Tabla roles. sistema = protegido (no se edita, no se inactiva, no se elimina).
module.exports = crearModelo('roles', { idCampo: 'id_rol', semilla: semillas.roles });
