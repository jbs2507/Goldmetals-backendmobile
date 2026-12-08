const crearControlador = require('./crudController');

module.exports = crearControlador(require('../services/clienteService'), { archivoCsv: 'clientes' });
