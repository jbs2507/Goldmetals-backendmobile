const crearModelo = require('./crearModelo');

// Tabla tipos_documento: Cámara de Comercio, RUT, RUCOM, Contrato, Factura... (el service completa los que falten).
module.exports = crearModelo('tipos_documento', { idCampo: 'id_tipo_documento' });
