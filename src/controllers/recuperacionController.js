const recuperacionService = require('../services/recuperacionService');
const { validarOlvide, validarToken, validarRestablecer, validarNuevaContrasena } = require('../validators/recuperacionValidator');
const { parseId } = require('../validators/campos');

const olvide = async (req, res) => res.json(await recuperacionService.solicitar(validarOlvide(req.body).correo));
const verificarEnlace = async (req, res) => res.json(await recuperacionService.verificarEnlace(validarToken(req.body).token));
const restablecer = async (req, res) => res.json(await recuperacionService.restablecer(validarRestablecer(req.body)));
const restablecerPorAdmin = async (req, res) =>
  res.json(await recuperacionService.restablecerPorAdmin(parseId(req.params.id), validarNuevaContrasena(req.body).contrasena, req.usuario, req.sesion));

module.exports = { olvide, verificarEnlace, restablecer, restablecerPorAdmin };
