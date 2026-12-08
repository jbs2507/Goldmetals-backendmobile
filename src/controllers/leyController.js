const crearControlador = require('./crudController');
const leyService = require('../services/leyService');

module.exports = {
  ...crearControlador(leyService, { archivoCsv: 'leyes' }),

  // Precio del oro en vivo (API de oro + TRM) y lo que le toca a cada ley.
  mercado: async (req, res) => res.json(await leyService.referencia()),

  // Pone en cada ley (24k, 22k...) el precio del mercado de hoy.
  actualizarPrecios: async (req, res) => res.json(await leyService.actualizarPreciosMercado()),
};
