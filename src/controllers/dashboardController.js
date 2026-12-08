const dashboardService = require('../services/dashboardService');
const { ForbiddenError } = require('../errors');

async function resumen(req, res) {
  // Los números del Dashboard son "estadísticas": solo los ve quien tenga ese dato sensible.
  if (!req.usuario.permisos.includes('datos.estadisticas')) {
    throw new ForbiddenError('No tienes permiso para ver las estadísticas');
  }
  res.json(await dashboardService.resumen(req.usuario.permisos, { conteos: ['1', 'true'].includes(String(req.query.conteos)) }));
}

module.exports = { resumen };
