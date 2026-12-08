const seguridad = require('../services/seguridadService');
const authService = require('../services/authService');
const dosPasosService = require('../services/dosPasosService');
const usuarioService = require('../services/usuarioService');
const { rolAdmin } = require('../config/auth');
const { ForbiddenError } = require('../errors');
const { parseId } = require('../validators/campos');

/** Solo el rol Administrador puede ver el registro de seguridad. */
function exigirAdmin(req) {
  if (req.usuario.rol !== rolAdmin) throw new ForbiddenError('Solo un Administrador puede ver el registro de seguridad');
}

// GET /api/seguridad/eventos?tipo=&correo=&ip=&desde=&limite=
async function eventos(req, res) {
  exigirAdmin(req);
  const { tipo, correo, ip, desde, limite } = req.query;
  res.json(await seguridad.listar({ tipo, correo, ip, desde, limite }));
}

// POST /api/seguridad/usuarios/:id/cerrar-sesiones
async function cerrarSesionesDe(req, res) {
  const id = parseId(req.params.id);
  await usuarioService.exigirPuedeTocar(req.usuario, id);
  const propia = id === req.usuario.id_usuario;
  res.json(await authService.cerrarSesiones(id, { rol: propia ? req.usuario.rol : null, sesion: propia ? req.sesion : null, req, actor: req.usuario }));
}

// POST /api/seguridad/usuarios/:id/quitar-2fa
async function quitarDosPasos(req, res) {
  const id = parseId(req.params.id);
  await usuarioService.exigirPuedeTocar(req.usuario, id);
  res.json(await dosPasosService.quitar(id, { req, actor: req.usuario }));
}

module.exports = { eventos, cerrarSesionesDe, quitarDosPasos };
