const express = require('express');
const { autenticar } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisoMiddleware');
const asyncHandler = require('../utils/asyncHandler');
const ctrl = require('../controllers/compraController');

const router = express.Router();
const h = asyncHandler;

router.use(autenticar);

router.get('/', requierePermiso('compras', 'ver'), h(ctrl.listar));
router.get('/:id', requierePermiso('compras', 'ver'), h(ctrl.obtener));
router.post('/', requierePermiso('compras', 'crear'), h(ctrl.crear));
router.put('/:id', requierePermiso('compras', 'editar'), h(ctrl.actualizar));
// Aprobar / devolver a registrada: "editar". Anular: además "eliminar" (lo revisa el controller). No hay DELETE: no se borran compras.
router.patch('/:id/estado', requierePermiso('compras', 'editar'), h(ctrl.cambiarEstado));

module.exports = router;
