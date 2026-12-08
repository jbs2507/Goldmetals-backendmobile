const express = require('express');
const ctrl = require('../controllers/verificacionController');
const { autenticar } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisoMiddleware');
const asyncHandler = require('../utils/asyncHandler');
const { limitarPeticiones } = require('../utils/limitador');
const { limitarEnviosPorCorreo } = require('../middlewares/seguridadIp');
const { exigirCaptcha } = require('../middlewares/captcha');

const QUINCE_MIN = 15 * 60 * 1000;
const limiteVerificar = limitarPeticiones({ max: 20, ventanaMs: QUINCE_MIN });
const limiteReenviar = limitarPeticiones({ max: 10, ventanaMs: QUINCE_MIN, mensaje: 'Pediste demasiados códigos.' });

// Se monta en /api/auth y en /api/usuarios (ver routes/index.js), junto a las rutas que ya existen ahí.
// Las de /auth son públicas: las usa la persona que todavía no puede iniciar sesión.
const auth = express.Router();
auth.post('/verificar-correo', limiteVerificar, asyncHandler(ctrl.verificar));
auth.post('/reenviar-codigo', limiteReenviar, exigirCaptcha, limitarEnviosPorCorreo, asyncHandler(ctrl.reenviar));

const usuarios = express.Router();
usuarios.post('/:id/reenviar-codigo', autenticar, requierePermiso('usuarios', 'editar'), asyncHandler(ctrl.reenviarPorAdmin));
usuarios.post('/:id/confirmar-correo', autenticar, requierePermiso('usuarios', 'editar'), asyncHandler(ctrl.confirmarPorAdmin));

module.exports = { auth, usuarios };
