const express = require('express');
const { autenticar } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisoMiddleware');
const asyncHandler = require('../utils/asyncHandler');
const ctrl = require('../controllers/abonoController');

// Módulo Abonos (permiso "abonos"): los pagos de los pedidos. No hay DELETE: los abonos no se borran, se anulan.
const router = express.Router();
const h = asyncHandler;

router.use(autenticar);

router.get('/', requierePermiso('abonos', 'ver'), h(ctrl.listar));
router.get('/pendientes', requierePermiso('abonos', 'crear'), h(ctrl.pendientes)); // pedidos con saldo, para el formulario
router.get('/:id', requierePermiso('abonos', 'ver'), h(ctrl.obtener));
router.post('/', requierePermiso('abonos', 'crear'), h(ctrl.crear));
router.patch('/:id/anular', requierePermiso('abonos', 'eliminar'), h(ctrl.anular));

module.exports = router;
