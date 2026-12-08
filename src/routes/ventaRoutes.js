const express = require('express');
const { autenticar } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisoMiddleware');
const asyncHandler = require('../utils/asyncHandler');
const ctrl = require('../controllers/ventaController');

const router = express.Router();
const h = asyncHandler;

router.use(autenticar);

router.get('/', requierePermiso('ventas', 'ver'), h(ctrl.listar));
router.get('/:id', requierePermiso('ventas', 'ver'), h(ctrl.obtener));
router.post('/', requierePermiso('ventas', 'crear'), h(ctrl.crear));
router.put('/:id', requierePermiso('ventas', 'editar'), h(ctrl.actualizar));
// Despachar / entregar: "editar". Anular: además "eliminar" (lo revisa el controller). No hay DELETE: no se borran ventas.
router.patch('/:id/estado', requierePermiso('ventas', 'editar'), h(ctrl.cambiarEstado));

module.exports = router;
