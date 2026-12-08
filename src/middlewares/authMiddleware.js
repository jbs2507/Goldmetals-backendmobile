const { verificarToken, huellaContrasena } = require('../utils/jwtUtils');
const permisoService = require('../services/permisoService');
const asyncHandler = require('../utils/asyncHandler');
const cacheContexto = require('../utils/cacheContexto');
const { UnauthorizedError, ForbiddenError } = require('../errors');

/**
 * Exige un token válido (Authorization: Bearer <token>).
 * El usuario y sus permisos se leen de la base, con una caché de pocos segundos (ver cacheContexto): si el administrador
 * inactiva al usuario o a su rol, el token deja de servir en cuanto vence esa caché (15 s). Lo mismo pasa cuando cambia su contraseña:
 * los tokens emitidos con la contraseña anterior se rechazan (ver huellaContrasena).
 */
const autenticar = asyncHandler(async (req, res, next) => {
  const [tipo, token] = (req.headers.authorization || '').split(' ');
  if (tipo !== 'Bearer' || !token) throw new UnauthorizedError('Debes iniciar sesión');

  const payload = verificarToken(token);
  const { usuario, rol, permisos } = await cacheContexto.obtener(
    Number(payload.sub),
    () => permisoService.contextoDeUsuario(Number(payload.sub))
  );

  if (!usuario || usuario.estado !== 'ACTIVO') throw new UnauthorizedError('Tu sesión ya no es válida');
  if (!rol || rol.estado !== 'ACTIVO') throw new ForbiddenError('Tu rol está inactivo. Contacta al administrador.');
  if (!payload.pv || payload.pv !== huellaContrasena(usuario.contrasena)) {
    throw new UnauthorizedError('Tu contraseña cambió. Inicia sesión de nuevo.');
  }
  // Se cerraron todas las sesiones (sin cambiar la contraseña). Los tokens anteriores no traen "sv": cuentan como 0.
  if ((payload.sv || 0) !== (usuario.sesion_version || 0)) {
    throw new UnauthorizedError('Tu sesión fue cerrada. Inicia sesión de nuevo.');
  }

  req.usuario = {
    id_usuario: usuario.id_usuario,
    nombre_completo: usuario.nombre_completo,
    correo: usuario.correo,
    rol: rol.nombre,
    permisos,
  };
  // Cuándo vence esta sesión (segundos): sirve para renovar el token sin alargar ni acortar la sesión.
  req.sesion = { exp: payload.exp };
  next();
});

module.exports = { autenticar };
