const express = require('express');
const { autenticar } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisoMiddleware');
const asyncHandler = require('../utils/asyncHandler');
const ctrl = require('../controllers/pedidoController');

const router = express.Router();
const h = asyncHandler;

router.use(autenticar);

router.get('/', requierePermiso('pedidos', 'ver'), h(ctrl.listar));
router.get('/:id', requierePermiso('pedidos', 'ver'), h(ctrl.obtener));
router.post('/', requierePermiso('pedidos', 'crear'), h(ctrl.crear));
// Los abonos (el saldo del 10 %) ya no se registran aquí: viven en el módulo Abonos (/api/abonos).
// Entregar: "editar". Anular: además "eliminar" (lo revisa el controller). No hay DELETE: no se borran pedidos.
router.patch('/:id/estado', requierePermiso('pedidos', 'editar'), h(ctrl.cambiarEstado));

module.exports = router;
