const crearModelo = require('./crearModelo');
const semillas = require('./semillas');

// Tabla rol_dato_sensible (tabla puente).
module.exports = crearModelo('rol_dato_sensible', { idCampo: 'id', sinId: true, semilla: semillas.rolDatoSensible });
