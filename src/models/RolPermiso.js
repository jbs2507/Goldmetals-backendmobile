const crearModelo = require('./crearModelo');
const semillas = require('./semillas');

// Tabla rol_permiso: un permiso = (rol, módulo, privilegio). Tabla puente: no tiene id propio.
module.exports = crearModelo('rol_permiso', { idCampo: 'id', sinId: true, semilla: semillas.rolPermiso });
