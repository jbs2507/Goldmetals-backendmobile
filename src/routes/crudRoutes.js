const express = require('express');
const { autenticar } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisoMiddleware');
const asyncHandler = require('../utils/asyncHandler');

/**
 * Rutas estándar de un módulo: el permiso es "<modulo>.<accion>" (clientes.ver, clientes.crear...).
 * "/resumen" y "/exportar" van antes de "/:id" para que no se tomen como un id.
 */
function crearRutas(modulo, ctrl) {
  const router = express.Router();
  const h = asyncHandler;

  router.use(autenticar);

  router.get('/', requierePermiso(modulo, 'ver'), h(ctrl.listar));
  router.get('/resumen', requierePermiso(modulo, 'ver'), h(ctrl.resumen));
  router.get('/exportar', requierePermiso(modulo, 'descargar'), h(ctrl.exportar));
  router.get('/:id', requierePermiso(modulo, 'ver'), h(ctrl.obtener));
  router.post('/', requierePermiso(modulo, 'crear'), h(ctrl.crear));
  router.put('/:id', requierePermiso(modulo, 'editar'), h(ctrl.actualizar));
  router.patch('/:id/estado', requierePermiso(modulo, 'editar'), h(ctrl.cambiarEstado));
  router.delete('/:id', requierePermiso(modulo, 'eliminar'), h(ctrl.eliminar));

  return router;
}

module.exports = crearRutas;
