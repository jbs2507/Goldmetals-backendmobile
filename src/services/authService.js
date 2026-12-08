const Usuario = require('../models/Usuario');
const { ci } = require('../models/criterios');
const permisoService = require('./permisoService');
const usuarioService = require('./usuarioService');
const verificacion = require('./verificacionCorreoService');
const { hashPasswordSync, compararPassword } = require('../utils/passwordUtils');
const { firmarToken, firmarTokenConVencimiento, huellaContrasena } = require('../utils/jwtUtils');
const { textoEspera } = require('../utils/limitador');
const cacheContexto = require('../utils/cacheContexto');
const env = require('../config/env');
const seguridad = require('./seguridadService');
const dosPasos = require('./dosPasosService');
const { avisarInicioNuevo } = require('./avisoSeguridad');
const { UnauthorizedError, ForbiddenError, TooManyRequestsError, NotFoundError } = require('../errors');

// Hash de relleno: si el correo no existe igual se compara contra algo,
// así tardar lo mismo no delata qué correos están registrados.
const HASH_FALSO = hashPasswordSync('contrasena-que-nadie-usa');

/**
 * Suma un intento fallido a la cuenta. Al llegar a CUENTA_MAX_INTENTOS seguidos la cuenta queda bloqueada CUENTA_BLOQUEO_MIN minutos.
 * Esto vive en la base de datos: sobrevive a reinicios del servidor (el bloqueo por dirección de internet vive en memoria).
 */
async function registrarFallo(usuario, req) {
  const intentos = (usuario.intentos_fallidos || 0) + 1;
  if (intentos >= env.CUENTA_MAX_INTENTOS) {
    await Usuario.update(usuario.id_usuario, {
      intentos_fallidos: 0,
      bloqueado_hasta: new Date(Date.now() + env.CUENTA_BLOQUEO_MIN * 60 * 1000).toISOString(),
    });
    seguridad.registrar('CUENTA_BLOQUEADA', { req, usuario, detalle: { minutos: env.CUENTA_BLOQUEO_MIN } });
  } else {
    await Usuario.update(usuario.id_usuario, { intentos_fallidos: intentos });
  }
}

/**
 * Login con correo y contraseña. Devuelve { token, usuario }.
 * Si la persona tiene la verificación en dos pasos activa y todavía no mandó el código, devuelve { requiere_2fa: true } (la web pide el código y repite).
 */
async function login({ correo, contrasena, recordarme, codigo_2fa: codigo2fa }, req = null) {
  const usuario = await Usuario.findOne({ correo: ci(correo) });

  if (usuario && usuario.bloqueado_hasta) {
    const falta = new Date(usuario.bloqueado_hasta).getTime() - Date.now();
    if (falta > 0) {
      const seg = Math.ceil(falta / 1000);
      throw new TooManyRequestsError(
        `Tu cuenta está bloqueada por demasiados intentos fallidos. Intenta de nuevo en ${textoEspera(seg)} o usa «¿Olvidaste tu contraseña?».`,
        seg
      );
    }
  }

  const coincide = await compararPassword(contrasena, usuario ? usuario.contrasena : HASH_FALSO);

  if (!usuario || !coincide) {
    if (usuario) await registrarFallo(usuario, req);
    seguridad.registrar('LOGIN_FALLIDO', { req, usuario, correo });
    // Mismo mensaje para "correo no existe" y "contraseña incorrecta".
    throw new UnauthorizedError('Correo o contraseña incorrectos');
  }

  // Estos avisos solo se muestran a quien ya demostró conocer la contraseña.
  if (usuario.estado !== 'ACTIVO') {
    // Un usuario nuevo que aún no escribió el código de su correo también está inactivo: a él se le dice qué le falta.
    if (await verificacion.pendiente(usuario.correo)) {
      const e = new ForbiddenError('Confirma tu correo para activar tu cuenta: escribe el código que te enviamos.');
      e.codigo = 'CORREO_SIN_VERIFICAR'; // la web lo usa para llevarlo a la pantalla del código
      throw e;
    }
    throw new ForbiddenError('Tu usuario está inactivo. Contacta al administrador.');
  }
  const { rol, permisos } = await permisoService.contextoDeUsuario(usuario.id_usuario);
  if (!rol) throw new ForbiddenError('Tu usuario no tiene un rol asignado. Contacta al administrador.');
  if (rol.estado !== 'ACTIVO') throw new ForbiddenError('Tu rol está inactivo. Contacta al administrador.');

  // Segundo paso (solo si la persona lo activó). Un código equivocado cuenta como intento fallido igual que una contraseña equivocada.
  if (usuario.totp_activo) {
    const c = typeof codigo2fa === 'string' ? codigo2fa.trim() : '';
    if (!c) return { requiere_2fa: true };
    if (!(await dosPasos.verificarSegundoPaso(usuario, c))) {
      await registrarFallo(usuario, req);
      seguridad.registrar('DOS_PASOS_FALLIDO', { req, usuario });
      throw new UnauthorizedError('El código de verificación no es correcto');
    }
  }

  const actualizado = await Usuario.update(usuario.id_usuario, { intentos_fallidos: 0, bloqueado_hasta: null, ultimo_acceso: new Date().toISOString() });
  const token = firmarToken(
    { sub: usuario.id_usuario, rol: rol.nombre, pv: huellaContrasena(usuario.contrasena), sv: usuario.sesion_version || 0 },
    { recordar: Boolean(recordarme) }
  );
  seguridad.registrarIngreso(usuario, req, (origen) => avisarInicioNuevo(usuario, origen));
  return { token, usuario: usuarioService.aPublico(actualizado, rol, permisos) };
}

/**
 * Cierra TODAS las sesiones abiertas de la persona (en cualquier dispositivo) sin cambiar su contraseña.
 * Si ella misma lo pide, su sesión actual sigue con un token nuevo (mismo vencimiento).
 */
async function cerrarSesiones(idUsuario, { rol = null, sesion = null, req = null, actor = null } = {}) {
  const usuario = await Usuario.findById(idUsuario);
  if (!usuario) throw new NotFoundError('Usuario no encontrado');
  const sv = (usuario.sesion_version || 0) + 1;
  await Usuario.update(idUsuario, { sesion_version: sv });
  cacheContexto.invalidar(idUsuario);
  seguridad.registrar('SESIONES_CERRADAS', { req, usuario, detalle: actor && actor.id_usuario !== idUsuario ? { por: actor.correo } : null });
  const respuesta = { mensaje: 'Cerramos todas las sesiones abiertas.' };
  if (sesion && rol) {
    respuesta.token = firmarTokenConVencimiento({ sub: idUsuario, rol, pv: huellaContrasena(usuario.contrasena), sv }, sesion.exp);
  }
  return respuesta;
}

/** Datos del usuario en sesión (con sus permisos actuales). */
async function perfil(id_usuario) {
  const { usuario, rol, permisos } = await permisoService.contextoDeUsuario(id_usuario);
  return usuarioService.aPublico(usuario, rol, permisos);
}

module.exports = { login, perfil, cerrarSesiones };
