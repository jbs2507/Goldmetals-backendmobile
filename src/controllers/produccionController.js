const servicio = require('../services/produccionService');
const { ForbiddenError } = require('../errors');
const { parseId } = require('../validators/campos');

module.exports = {
  listar: async (req, res) => res.json(await servicio.listar()),
  obtener: async (req, res) => res.json(await servicio.obtener(parseId(req.params.id))),
  cambiarEstado: async (req, res) => {
    // Las órdenes no se crean ni se borran a mano (nacen del pedido); anular es lo que protege el permiso "eliminar".
    if (String((req.body || {}).estado || '').toUpperCase() === 'ANULADA' && !req.usuario.permisos.includes('produccion.eliminar')) {
      throw new ForbiddenError('No tienes permiso para anular producciones');
    }
    res.json(await servicio.cambiarEstado(parseId(req.params.id), req.body || {}, req.usuario));
  },
};
