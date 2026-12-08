const crearModelo = require('./crearModelo');

// Tabla verificacion_codigo: el código de 6 dígitos que se manda al correo de un usuario nuevo para confirmarlo.
// Una fila PENDIENTE = ese correo todavía no está confirmado (el usuario no puede activarse). VERIFICADO = ya se confirmó.
module.exports = crearModelo('verificacion_codigo', { idCampo: 'id_verificacion' });
