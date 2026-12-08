const crearRutas = require('./crudRoutes');
const ctrl = require('../controllers/empleadoController');
const { requierePermiso } = require('../middlewares/permisoMiddleware');
const asyncHandler = require('../utils/asyncHandler');

const router = crearRutas('empleados', ctrl);

router.post('/:id/reenviar-codigo', requierePermiso('empleados', 'editar'), asyncHandler(ctrl.reenviarCodigo));
router.post('/:id/dar-acceso', requierePermiso('empleados', 'editar'), asyncHandler(ctrl.darAcceso));
router.post('/desde-cliente/:idCliente', requierePermiso('empleados', 'crear'), asyncHandler(ctrl.crearDesdeCliente));
router.post('/:id/quitar-acceso', requierePermiso('empleados', 'editar'), asyncHandler(ctrl.quitarAcceso));

module.exports = router;
