const crearModelo = require('./crearModelo');
const semillas = require('./semillas');

// Información extra que un rol puede ver, independiente del módulo (tabla datos_sensibles).
module.exports = crearModelo('datos_sensibles', { idCampo: 'id_dato_sensible', semilla: semillas.datosSensibles });
