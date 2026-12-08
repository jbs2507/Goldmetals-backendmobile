const express = require('express');
const { autenticar } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisoMiddleware');
const asyncHandler = require('../utils/asyncHandler');
const ctrl = require('../controllers/produccionController');

const router = express.Router();
const h = asyncHandler;

router.use(autenticar);

// Las órdenes de producción se crean solas al registrar un pedido: aquí solo se consultan y se les cambia el estado.
router.get('/', requierePermiso('produccion', 'ver'), h(ctrl.listar));
router.get('/:id', requierePermiso('produccion', 'ver'), h(ctrl.obtener));
// Iniciar y finalizar: "editar". Anular: además "eliminar" (lo revisa el controller).
router.patch('/:id/estado', requierePermiso('produccion', 'editar'), h(ctrl.cambiarEstado));

module.exports = router;
