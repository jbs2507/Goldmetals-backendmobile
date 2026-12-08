const crearRutas = require('./crudRoutes');

module.exports = crearRutas('proveedores', require('../controllers/proveedorController'));
