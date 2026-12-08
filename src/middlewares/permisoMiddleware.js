const { UnauthorizedError, ForbiddenError } = require('../errors');

/** Exige un permiso concreto: requierePermiso('compras', 'crear'). Va después de autenticar. */
function requierePermiso(modulo, accion) {
  return (req, res, next) => {
    if (!req.usuario) throw new UnauthorizedError('Debes iniciar sesión');
    if (!req.usuario.permisos.includes(`${modulo}.${accion}`)) {
      throw new ForbiddenError(`No tienes permiso para ${accion} en ${modulo}`);
    }
    next();
  };
}

module.exports = { requierePermiso };
