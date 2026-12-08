const servicio = require('../services/abonoService');
const { parseId } = require('../validators/campos');

module.exports = {
  listar: async (req, res) => res.json(await servicio.listar()),
  pendientes: async (req, res) => res.json(await servicio.pendientes()),
  obtener: async (req, res) => res.json(await servicio.obtener(parseId(req.params.id))),
  crear: async (req, res) => res.status(201).json(await servicio.crear(req.body || {}, req.usuario)),
  anular: async (req, res) => res.json(await servicio.anular(parseId(req.params.id), req.body || {})),
};
