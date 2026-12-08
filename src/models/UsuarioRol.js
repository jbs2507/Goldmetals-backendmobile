const crearModelo = require('./crearModelo');
const semillas = require('./semillas');

// Tabla usuarios_roles (tabla puente). La base permite varios roles por usuario,
// pero la web usa uno solo: el service lo garantiza (asignarRol reemplaza).
module.exports = crearModelo('usuarios_roles', { idCampo: 'id', sinId: true, semilla: semillas.usuariosRoles });
