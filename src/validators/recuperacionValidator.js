const { Errores, texto, validarCorreo, validarContrasena } = require('./campos');

function validarOlvide(body = {}) {
  const e = new Errores();
  const correo = validarCorreo(e, body.correo);
  e.lanzar();
  return { correo };
}

function validarToken(body = {}) {
  const e = new Errores();
  const token = texto(body.token);
  if (!/^[a-f0-9]{64}$/.test(token)) e.agregar('token', 'El enlace no es válido o ya venció. Solicita uno nuevo.');
  e.lanzar();
  return { token };
}

function validarRestablecer(body = {}) {
  const e = new Errores();
  const token = texto(body.token);
  if (!/^[a-f0-9]{64}$/.test(token)) e.agregar('token', 'El enlace no es válido o ya venció. Solicita uno nuevo.');
  const contrasena = validarContrasena(e, body.contrasena);
  e.lanzar();
  return { token, contrasena };
}

/** Nueva contraseña que pone el administrador a otro usuario. */
function validarNuevaContrasena(body = {}) {
  const e = new Errores();
  const contrasena = validarContrasena(e, body.contrasena);
  e.lanzar();
  return { contrasena };
}

module.exports = { validarOlvide, validarToken, validarRestablecer, validarNuevaContrasena };
