const crearModelo = require('./crearModelo');

// Tabla documentos_archivo: el contenido (bytes) de cada documento. Va aparte para que los listados de documentos
// nunca arrastren los archivos. Una fila por documento (id_documento); sin columna id propia.
module.exports = crearModelo('documentos_archivo', { idCampo: 'id_documento', sinId: true });
