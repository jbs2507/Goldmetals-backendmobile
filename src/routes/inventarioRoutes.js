const express = require('express');
const { autenticar } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisoMiddleware');
const asyncHandler = require('../utils/asyncHandler');
const ctrl = require('../controllers/inventarioController');

const router = express.Router();

router.use(autenticar);

// El inventario se lee aquí; lo mueven las compras (entrada de oro), el ingreso manual de materiales polimetálicos y,
// más adelante, las ventas (salidas).
router.get('/', requierePermiso('insumos', 'ver'), asyncHandler(ctrl.listar));
router.post('/materiales', requierePermiso('insumos', 'crear'), asyncHandler(ctrl.crearMaterial));
router.put('/materiales/:id', requierePermiso('insumos', 'editar'), asyncHandler(ctrl.actualizarMaterial));
// Anular un ingreso manual (los de oro se anulan anulando su compra).
router.patch('/:id/anular', requierePermiso('insumos', 'eliminar'), asyncHandler(ctrl.anular));

module.exports = router;
