const Usuario = require('../models/Usuario');
const authService = require('./authService');
const { hashPassword, compararPassword } = require('../utils/passwordUtils');
const { firmarTokenConVencimiento, huellaContrasena } = require('../utils/jwtUtils');
const cacheContexto = require('../utils/cacheContexto');
const { avisarCambioContrasena } = require('./avisoSeguridad');
const { NotFoundError, ValidationError } = require('../errors');

/** El usuario en sesión cambia su nombre y su teléfono. Devuelve su perfil actualizado (con permisos). */
async function actualizar(idUsuario, { nombre_completo, telefono }) {
  if (!(await Usuario.findById(idUsuario))) throw new NotFoundError('Usuario no encontrado');
  await Usuario.update(idUsuario, { nombre_completo, telefono: telefono || null });
  cacheContexto.invalidar(idUsuario);
  return authService.perfil(idUsuario);
}

/**
 * Cambia su propia contraseña pidiendo la actual (por si alguien deja la sesión abierta).
 * Cierra las demás sesiones (los tokens viejos dejan de servir) y devuelve un token nuevo para ESTA sesión,
 * con el mismo vencimiento que tenía.
 */
async function cambiarContrasena(idUsuario, { contrasena_actual, contrasena_nueva }, { rol, sesion } = {}) {
  const usuario = await Usuario.findById(idUsuario);
  if (!usuario) throw new NotFoundError('Usuario no encontrado');

  if (!(await compararPassword(contrasena_actual, usuario.contrasena))) {
    await Usuario.update(idUsuario, { intentos_fallidos: usuario.intentos_fallidos + 1 });
    // 400 y no 401: un 401 haría que la web cierre la sesión como si el token hubiera vencido.
    throw new ValidationError('Hay datos inválidos', [{ campo: 'contrasena_actual', mensaje: 'La contraseña actual no es correcta' }]);
  }
  const hash = await hashPassword(contrasena_nueva);
  await Usuario.update(idUsuario, { contrasena: hash, intentos_fallidos: 0 });
  cacheContexto.invalidar(idUsuario); // sin esto, el token viejo seguiría sirviendo hasta que venza la caché
  avisarCambioContrasena(usuario, 'perfil');
  const token = firmarTokenConVencimiento({ sub: idUsuario, rol, pv: huellaContrasena(hash), sv: usuario.sesion_version || 0 }, sesion.exp);
  return { mensaje: 'Contraseña actualizada. Cerramos tus otras sesiones.', token };
}

module.exports = { actualizar, cambiarContrasena };
