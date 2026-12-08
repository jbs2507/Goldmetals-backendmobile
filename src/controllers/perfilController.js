const perfilService = require('../services/perfilService');
const { validarPerfil, validarCambioContrasena } = require('../validators/perfilValidator');

const actualizar = async (req, res) =>
  res.json({ usuario: await perfilService.actualizar(req.usuario.id_usuario, validarPerfil(req.body)) });

const cambiarContrasena = async (req, res) =>
  res.json(
    await perfilService.cambiarContrasena(req.usuario.id_usuario, validarCambioContrasena(req.body), {
      rol: req.usuario.rol,
      sesion: req.sesion,
    })
  );

module.exports = { actualizar, cambiarContrasena };
