const crearModelo = require('./crearModelo');

// Tabla documentos: un registro por archivo cargado (de un proveedor, cliente, compra...). El contenido vive en DocumentoArchivo.
module.exports = crearModelo('documentos', { idCampo: 'id_documento' });
