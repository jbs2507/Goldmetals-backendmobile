const crearControlador = require('./crudController');

module.exports = crearControlador(require('../services/acopioService'), { archivoCsv: 'acopios' });
