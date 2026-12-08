const express = require('express');
const ctrl = require('../controllers/seguridadController');
const { autenticar } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisoMiddleware');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

router.use(autenticar);

// Registro de eventos de seguridad (solo rol Administrador).
router.get('/eventos', asyncHandler(ctrl.eventos));
// Acciones de un administrador sobre otra cuenta (necesitan el permiso de editar usuarios).
router.post('/usuarios/:id/cerrar-sesiones', requierePermiso('usuarios', 'editar'), asyncHandler(ctrl.cerrarSesionesDe));
router.post('/usuarios/:id/quitar-2fa', requierePermiso('usuarios', 'editar'), asyncHandler(ctrl.quitarDosPasos));

module.exports = router;
