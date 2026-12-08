const authService = require('../services/authService');
const dosPasosService = require('../services/dosPasosService');
const { validarLogin } = require('../validators/authValidator');

async function login(req, res) {
  const r = await authService.login(validarLogin(req.body), req);
  // 202: la contraseña estuvo bien pero falta el código de la app autenticadora (no cuenta como intento fallido ni como ingreso).
  res.status(r.requiere_2fa ? 202 : 200).json(r);
}

async function me(req, res) {
  res.json({ usuario: await authService.perfil(req.usuario.id_usuario) });
}

// Verificación en dos pasos (de la persona en sesión)
const dosPasosEstado = async (req, res) => res.json(await dosPasosService.estado(req.usuario.id_usuario));
const dosPasosIniciar = async (req, res) => res.json(await dosPasosService.iniciar(req.usuario.id_usuario, { contrasena: (req.body || {}).contrasena }));
const dosPasosActivar = async (req, res) => res.json(await dosPasosService.activar(req.usuario.id_usuario, { codigo: (req.body || {}).codigo }, req));
const dosPasosDesactivar = async (req, res) => {
  const { contrasena, codigo } = req.body || {};
  res.json(await dosPasosService.desactivar(req.usuario.id_usuario, { contrasena, codigo }, req));
};

// Cerrar todas las sesiones abiertas (la actual sigue con un token nuevo)
const cerrarSesiones = async (req, res) =>
  res.json(await authService.cerrarSesiones(req.usuario.id_usuario, { rol: req.usuario.rol, sesion: req.sesion, req }));

module.exports = { login, me, dosPasosEstado, dosPasosIniciar, dosPasosActivar, dosPasosDesactivar, cerrarSesiones };
