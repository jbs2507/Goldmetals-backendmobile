const { Errores, texto } = require('./campos');

function validarLogin(body = {}) {
  const e = new Errores();
  const correo = texto(body.correo).toLowerCase();
  if (!correo) e.agregar('correo', 'Ingresa tu correo');
  if (typeof body.contrasena !== 'string' || !body.contrasena) e.agregar('contrasena', 'Ingresa tu contraseña');
  e.lanzar();
  return {
    correo,
    contrasena: body.contrasena,
    recordarme: body.recordarme === true,
    codigo_2fa: typeof body.codigo_2fa === 'string' ? body.codigo_2fa.trim().slice(0, 20) : '',
  };
}

module.exports = { validarLogin };
