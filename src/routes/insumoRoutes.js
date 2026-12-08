const crearRutas = require('./crudRoutes');

module.exports = crearRutas('insumos', require('../controllers/insumoController'));
