const servicio = require('../services/compraService');
const { ForbiddenError } = require('../errors');
const { parseId } = require('../validators/campos');

// Anular es lo que la web protege con el permiso "eliminar": las compras no se eliminan, se anulan.
function exigirAnular(req) {
  if (!req.usuario.permisos.includes('compras.eliminar')) throw new ForbiddenError('No tienes permiso para anular compras');
}

module.exports = {
  listar: async (req, res) => res.json(await servicio.listar()),
  obtener: async (req, res) => res.json(await servicio.obtener(parseId(req.params.id))),
  crear: async (req, res) => res.status(201).json(await servicio.crear(req.body || {}, req.usuario)),
  actualizar: async (req, res) => {
    if (String((req.body || {}).estado || '').toUpperCase() === 'ANULADA') exigirAnular(req);
    res.json(await servicio.actualizar(parseId(req.params.id), req.body || {}, req.usuario));
  },
  cambiarEstado: async (req, res) => {
    if (String((req.body || {}).estado || '').toUpperCase() === 'ANULADA') exigirAnular(req);
    res.json(await servicio.cambiarEstado(parseId(req.params.id), req.body || {}, req.usuario));
  },
};
