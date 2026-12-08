const express = require('express');
const ctrl = require('../controllers/authController');
const { autenticar } = require('../middlewares/authMiddleware');
const { protegerLogin } = require('../middlewares/protegerLogin');
const { exigirCaptcha } = require('../middlewares/captcha');
const asyncHandler = require('../utils/asyncHandler');
const { limitarPeticiones } = require('../utils/limitador');

const QUINCE_MIN = 15 * 60 * 1000;
// Los códigos de 6 dígitos se podrían adivinar a fuerza bruta: se limita cuántas veces se prueban desde una misma dirección.
const limiteDosPasos = limitarPeticiones({ max: 15, ventanaMs: QUINCE_MIN });

const router = express.Router();

router.post('/login', protegerLogin, exigirCaptcha, asyncHandler(ctrl.login));
router.get('/me', autenticar, asyncHandler(ctrl.me));

router.get('/2fa', autenticar, asyncHandler(ctrl.dosPasosEstado));
router.post('/2fa/iniciar', autenticar, limiteDosPasos, asyncHandler(ctrl.dosPasosIniciar));
router.post('/2fa/activar', autenticar, limiteDosPasos, asyncHandler(ctrl.dosPasosActivar));
router.post('/2fa/desactivar', autenticar, limiteDosPasos, asyncHandler(ctrl.dosPasosDesactivar));
router.post('/cerrar-sesiones', autenticar, limiteDosPasos, asyncHandler(ctrl.cerrarSesiones));

module.exports = router;
