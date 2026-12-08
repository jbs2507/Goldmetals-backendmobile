const crearModelo = require('./crearModelo');

// Tabla contratos_cliente: cada contrato de colaboración generado para un cliente, con los datos usados (datos, JSON)
// y su estado (GENERADO -> EN_NOTARIA -> FIRMADO). El PDF firmado vive en documentos (id_documento).
module.exports = crearModelo('contratos_cliente', { idCampo: 'id_contrato' });
