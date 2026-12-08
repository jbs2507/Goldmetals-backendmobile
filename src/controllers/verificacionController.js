const verificacionService = require('../services/verificacionCorreoService');
const usuarioService = require('../services/usuarioService');
const { validarVerificar, validarReenviar } = require('../validators/verificacionValidator');
const { parseId } = require('../validators/campos');

const verificar = async (req, res) => res.json(await verificacionService.verificar(validarVerificar(req.body)));
const reenviar = async (req, res) => res.json(await verificacionService.reenviarPublico(validarReenviar(req.body).correo));
const reenviarPorAdmin = async (req, res) => res.json(await usuarioService.reenviarCodigo(parseId(req.params.id)));
const confirmarPorAdmin = async (req, res) => res.json(await usuarioService.confirmarCorreo(parseId(req.params.id)));

module.exports = { verificar, reenviar, reenviarPorAdmin, confirmarPorAdmin };
