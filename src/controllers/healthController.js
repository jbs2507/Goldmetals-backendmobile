const healthService = require('../services/healthService');

async function estado(req, res) {
  res.json(await healthService.obtenerEstado());
}

module.exports = { estado };
