const { Errores, texto, validarCorreo, validarContrasena } = require('./campos');

/** El código que llegó al correo: 6 dígitos (se aceptan espacios o guiones de más, por si lo copian con formato). */
function validarVerificar(body = {}) {
  const e = new Errores();
  const correo = validarCorreo(e, body.correo);
  const codigo = texto(typeof body.codigo === 'number' ? String(body.codigo) : body.codigo).replace(/[\s-]/g, '');
  if (!/^\d{6}$/.test(codigo)) e.agregar('codigo', 'Escribe el código de 6 dígitos que te enviamos');
  // La contraseña la crea el empleado aquí mismo, al confirmar su correo (el administrador ya no se la pone).
  let contrasena = null;
  if (typeof body.contrasena !== 'string' || body.contrasena === '') e.agregar('contrasena', 'Crea tu contraseña');
  else contrasena = validarContrasena(e, body.contrasena);
  e.lanzar();
  return { correo, codigo, contrasena };
}

function validarReenviar(body = {}) {
  const e = new Errores();
  const correo = validarCorreo(e, body.correo);
  e.lanzar();
  return { correo };
}

module.exports = { validarVerificar, validarReenviar };
