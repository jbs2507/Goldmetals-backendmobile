const crearModelo = require('./crearModelo');
const semillas = require('./semillas');

// Qué puede HACER un rol dentro de un módulo (tabla privilegios).
module.exports = crearModelo('privilegios', { idCampo: 'id_privilegio', semilla: semillas.privilegios });
