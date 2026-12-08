const express = require('express');
const ctrl = require('../controllers/recuperacionController');
const { autenticar } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisoMiddleware');
const asyncHandler = require('../utils/asyncHandler');
const { limitarPeticiones } = require('../utils/limitador');
const { limitarEnviosPorCorreo } = require('../middlewares/seguridadIp');
const { exigirCaptcha } = require('../middlewares/captcha');

const QUINCE_MIN = 15 * 60 * 1000;
const limiteOlvide = limitarPeticiones({ max: 10, ventanaMs: QUINCE_MIN, mensaje: 'Pediste demasiados enlaces.' });
const limiteEnlace = limitarPeticiones({ max: 30, ventanaMs: QUINCE_MIN });
const limiteRestablecer = limitarPeticiones({ max: 15, ventanaMs: QUINCE_MIN });

// Se monta en /api/auth y en /api/usuarios (ver routes/index.js), junto a las rutas que ya existen ahí.
const auth = express.Router();
auth.post('/olvide-contrasena', limiteOlvide, exigirCaptcha, limitarEnviosPorCorreo, asyncHandler(ctrl.olvide));
auth.post('/verificar-enlace', limiteEnlace, asyncHandler(ctrl.verificarEnlace));
auth.post('/restablecer-contrasena', limiteRestablecer, asyncHandler(ctrl.restablecer));

const usuarios = express.Router();
usuarios.post('/:id/restablecer-contrasena', autenticar, requierePermiso('usuarios', 'editar'), asyncHandler(ctrl.restablecerPorAdmin));

module.exports = { auth, usuarios };
