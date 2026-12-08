const crearModelo = require('./crearModelo');

// Tabla recuperacion_contrasena: guarda solo el HASH (sha256) del token que se envía al correo.
module.exports = crearModelo('recuperacion_contrasena', { idCampo: 'id_recuperacion' });
