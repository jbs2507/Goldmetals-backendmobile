const express = require('express');
const ctrl = require('../controllers/rolController');
const { autenticar } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisoMiddleware');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

router.use(autenticar);

router.get('/', requierePermiso('roles', 'ver'), asyncHandler(ctrl.listar));
router.get('/catalogo', requierePermiso('roles', 'ver'), asyncHandler(ctrl.catalogo)); // antes de "/:id"
router.get('/:id', requierePermiso('roles', 'ver'), asyncHandler(ctrl.obtener));
router.post('/', requierePermiso('roles', 'crear'), asyncHandler(ctrl.crear));
router.put('/:id', requierePermiso('roles', 'editar'), asyncHandler(ctrl.actualizar));
router.patch('/:id/estado', requierePermiso('roles', 'editar'), asyncHandler(ctrl.cambiarEstado));
router.delete('/:id', requierePermiso('roles', 'eliminar'), asyncHandler(ctrl.eliminar));

module.exports = router;
