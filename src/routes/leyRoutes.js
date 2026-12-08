const express = require('express');
const crearRutas = require('./crudRoutes');
const ctrl = require('../controllers/leyController');
const { autenticar } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisoMiddleware');
const asyncHandler = require('../utils/asyncHandler');

// Módulo "Leyes" (permiso "leyes"): las leyes del oro con su precio unitario.
//   /api/leyes   GET /, /resumen, /exportar, /:id; POST; PUT /:id; PATCH /:id/estado; DELETE /:id
//   /api/leyes/mercado               GET   precio del oro en vivo (API de oro + TRM) y lo que le toca a cada ley
//   /api/leyes/actualizar-precios    POST  pone en cada ley (24k, 22k...) el precio del mercado de hoy
const router = express.Router();
router.use(autenticar);
router.get('/mercado', requierePermiso('leyes', 'ver'), asyncHandler(ctrl.mercado));
router.post('/actualizar-precios', requierePermiso('leyes', 'editar'), asyncHandler(ctrl.actualizarPrecios));
router.use(crearRutas('leyes', ctrl));

module.exports = router;
