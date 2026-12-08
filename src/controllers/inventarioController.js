const servicio = require('../services/inventarioService');
const materialService = require('../services/materialService');
const { parseId } = require('../validators/campos');

module.exports = {
  listar: async (req, res) => res.json(await servicio.listar()),
  // Materiales polimetálicos: ingreso manual, edición y anulación.
  crearMaterial: async (req, res) => res.status(201).json(await materialService.crear(req.body || {}, req.usuario)),
  actualizarMaterial: async (req, res) => res.json(await materialService.actualizar(parseId(req.params.id), req.body || {})),
  anular: async (req, res) => res.json(await materialService.anular(parseId(req.params.id), req.body || {})),
};
