const servicio = require('../services/pedidoService');
const { ForbiddenError } = require('../errors');
const { parseId } = require('../validators/campos');

module.exports = {
  listar: async (req, res) => res.json(await servicio.listar()),
  obtener: async (req, res) => res.json(await servicio.obtener(parseId(req.params.id))),
  crear: async (req, res) => res.status(201).json(await servicio.crear(req.body || {}, req.usuario)),
  cambiarEstado: async (req, res) => {
    // Anular es lo que la web protege con el permiso "eliminar": los pedidos no se eliminan, se anulan.
    if (String((req.body || {}).estado || '').toUpperCase() === 'ANULADO' && !req.usuario.permisos.includes('pedidos.eliminar')) {
      throw new ForbiddenError('No tienes permiso para anular pedidos');
    }
    res.json(await servicio.cambiarEstado(parseId(req.params.id), req.body || {}, req.usuario));
  },
};
