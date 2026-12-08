const express = require('express');
const ctrl = require('../controllers/usuarioController');
const { autenticar } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisoMiddleware');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

router.use(autenticar);

router.get('/', requierePermiso('usuarios', 'ver'), asyncHandler(ctrl.listar));
router.get('/:id', requierePermiso('usuarios', 'ver'), asyncHandler(ctrl.obtener));
router.post('/', requierePermiso('usuarios', 'crear'), asyncHandler(ctrl.crear));
router.put('/:id', requierePermiso('usuarios', 'editar'), asyncHandler(ctrl.actualizar));
router.delete('/:id', requierePermiso('usuarios', 'eliminar'), asyncHandler(ctrl.eliminar));

module.exports = router;
