const express = require('express');
const ctrl = require('../controllers/perfilController');
const { autenticar } = require('../middlewares/authMiddleware');
const asyncHandler = require('../utils/asyncHandler');

// Se monta en /api/auth (ver routes/index.js). Cualquier usuario con sesión puede cambiar SUS propios datos.
const router = express.Router();

router.put('/perfil', autenticar, asyncHandler(ctrl.actualizar));
router.post('/cambiar-contrasena', autenticar, asyncHandler(ctrl.cambiarContrasena));

module.exports = router;
