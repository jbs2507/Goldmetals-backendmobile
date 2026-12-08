const crearModelo = require('./crearModelo');
const semillas = require('./semillas');

// Catálogo de módulos del sistema. solo_ver: el Dashboard solo tiene el privilegio VER.
module.exports = crearModelo('modulos', { idCampo: 'id_modulo', semilla: semillas.modulos });
