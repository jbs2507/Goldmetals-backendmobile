const {
  Errores, texto, validarNombre, validarCorreo, validarTelefono, validarContrasena, validarEstado,
} = require('./campos');

const hayRol = (b) => (b.rol !== undefined && b.rol !== null) || (b.id_rol !== undefined && b.id_rol !== null);

function validarRol(e, body) {
  if (body.id_rol !== undefined && body.id_rol !== null) {
    if (!Number.isInteger(body.id_rol) || body.id_rol <= 0) e.agregar('id_rol', 'El rol no es válido');
    return { id_rol: body.id_rol };
  }
  if (texto(body.rol) === '') e.agregar('rol', 'Selecciona un rol');
  return { rol: texto(body.rol) };
}

/** Datos para crear un usuario desde el módulo Usuarios. */
function validarCrear(body = {}) {
  const e = new Errores();
  const datos = {
    nombre_completo: validarNombre(e, body.nombre_completo),
    correo: validarCorreo(e, body.correo),
    telefono: validarTelefono(e, body.telefono),
    contrasena: validarContrasena(e, body.contrasena),
    estado: body.estado === undefined ? 'ACTIVO' : validarEstado(e, body.estado),
  };
  if (!hayRol(body)) e.agregar('rol', 'Selecciona un rol');
  else Object.assign(datos, validarRol(e, body));
  e.lanzar();
  return datos;
}

/** Cambios parciales: solo se validan (y devuelven) los campos que llegaron. */
function validarActualizar(body = {}) {
  const e = new Errores();
  const datos = {};
  if (body.nombre_completo !== undefined) datos.nombre_completo = validarNombre(e, body.nombre_completo);
  if (body.correo !== undefined) datos.correo = validarCorreo(e, body.correo);
  if (body.telefono !== undefined) datos.telefono = validarTelefono(e, body.telefono);
  if (body.estado !== undefined) datos.estado = validarEstado(e, body.estado);
  if (hayRol(body)) Object.assign(datos, validarRol(e, body));
  if (!Object.keys(datos).length && !e.lista.length) e.agregar('body', 'No hay datos para actualizar');
  e.lanzar();
  return datos;
}

module.exports = { validarCrear, validarActualizar };
