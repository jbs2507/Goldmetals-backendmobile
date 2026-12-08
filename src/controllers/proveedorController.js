const crearControlador = require('./crudController');

module.exports = crearControlador(require('../services/proveedorService'), { archivoCsv: 'proveedores' });
