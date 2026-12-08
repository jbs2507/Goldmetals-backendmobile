const { Errores, validarNombre, validarTelefono, validarContrasena } = require('./campos');

/** Lo que el usuario puede cambiar de su propio perfil. El correo y el rol no se cambian desde aquí. */
function validarPerfil(body = {}) {
  const e = new Errores();
  const datos = {
    nombre_completo: validarNombre(e, body.nombre_completo),
    telefono: validarTelefono(e, body.telefono),
  };
  e.lanzar();
  return datos;
}

function validarCambioContrasena(body = {}) {
  const e = new Errores();
  const actual = typeof body.contrasena_actual === 'string' ? body.contrasena_actual : '';
  if (!actual) e.agregar('contrasena_actual', 'Escribe tu contraseña actual');
  const nueva = validarContrasena(e, body.contrasena_nueva, 'contrasena_nueva');
  if (actual && nueva === actual) e.agregar('contrasena_nueva', 'La contraseña nueva debe ser diferente a la actual');
  e.lanzar();
  return { contrasena_actual: actual, contrasena_nueva: nueva };
}

module.exports = { validarPerfil, validarCambioContrasena };
