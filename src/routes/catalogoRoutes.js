const express = require('express');
const ctrl = require('../controllers/catalogoController');
const { autenticar } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisoMiddleware');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

// Catálogos para llenar los formularios: cualquier usuario con sesión puede consultarlos.
router.use(autenticar);
router.get('/tipos-identificacion', asyncHandler(ctrl.tiposIdentificacion));
router.get('/acopios', asyncHandler(ctrl.acopios));
router.get('/minas', asyncHandler(ctrl.minas));
router.get('/leyes', asyncHandler(ctrl.leyes));
router.get('/departamentos', asyncHandler(ctrl.departamentos));
router.get('/municipios', asyncHandler(ctrl.municipios));
router.get('/tasa-cambio', asyncHandler(ctrl.tasaCambio));
router.get('/insumos', asyncHandler(ctrl.insumos));
router.get('/ingresos-insumo', asyncHandler(ctrl.ingresosInsumo));
// Agregar una mina o un acopio desde el formulario de insumos exige poder crear insumos.
router.post('/minas', requierePermiso('insumos', 'crear'), asyncHandler(ctrl.crearMina));
router.post('/acopios', requierePermiso('insumos', 'crear'), asyncHandler(ctrl.crearAcopio));
// Agregar una ley desde el detalle de la compra exige poder crear compras.
router.post('/leyes', requierePermiso('compras', 'crear'), asyncHandler(ctrl.crearLey));

module.exports = router;
