const crearControlador = require('./crudController');

module.exports = crearControlador(require('../services/minaService'), { archivoCsv: 'minas' });
