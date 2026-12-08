const crearControlador = require('./crudController');

module.exports = crearControlador(require('../services/insumoService'), { archivoCsv: 'insumos' });
