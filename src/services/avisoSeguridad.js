const env = require('../config/env');
const mailer = require('../utils/mailer');
const urlWeb = require('../utils/urlWeb');
const { correoCambioContrasena, correoInicioNuevo } = require('../utils/plantillasCorreo');
const seguridad = require('./seguridadService');

/**
 * Le avisa por correo a la persona que la contraseña de su cuenta cambió (por si no fue ella).
 * origen: 'recuperacion' (con el enlace del correo), 'perfil' (ella misma, estando en sesión) o 'admin' (la restableció un administrador).
 * No espera al envío ni falla si el correo no sale: la contraseña ya se cambió.
 */
function avisarCambioContrasena(usuario, origen) {
  seguridad.registrar('CONTRASENA_CAMBIADA', { usuario, detalle: { origen } });
  const fecha = new Date().toLocaleString('es-CO', { timeZone: env.ZONA_HORARIA, dateStyle: 'long', timeStyle: 'short' });
  const { html, texto, adjuntos } = correoCambioContrasena({
    nombre: usuario.nombre_completo,
    origen,
    fecha,
    enlaceRecuperar: `${urlWeb()}/olvide-clave`,
  });
  mailer
    .enviarCorreo({ para: usuario.correo, asunto: 'Tu contraseña fue cambiada - Gold Metals App', texto, html, adjuntos })
    .catch((e) => console.error('[correo] No se pudo enviar el aviso de cambio de contraseña:', e.message));
}

/** Nombre legible del navegador y del sistema, sacado del texto que manda el navegador (ej. "Chrome en Windows"). */
function describirNavegador(agente) {
  const ua = String(agente || '');
  if (!ua) return 'No se pudo identificar';
  const nav = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Otro navegador';
  const so = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad|iOS/.test(ua) ? 'iOS' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : null;
  return so ? `${nav} en ${so}` : nav;
}

/**
 * Le avisa por correo a la persona que iniciaron sesión en su cuenta desde una IP y un navegador que no había usado antes.
 * Solo se manda si ya había entrado alguna vez (el primer ingreso no avisa). No espera al envío ni falla si el correo no sale.
 */
function avisarInicioNuevo(usuario, { ip, agente }) {
  const fecha = new Date().toLocaleString('es-CO', { timeZone: env.ZONA_HORARIA, dateStyle: 'long', timeStyle: 'short' });
  const { html, texto, adjuntos } = correoInicioNuevo({
    nombre: usuario.nombre_completo,
    fecha,
    ip: ip || 'desconocida',
    navegador: describirNavegador(agente),
    enlaceRecuperar: `${urlWeb()}/olvide-clave`,
  });
  mailer
    .enviarCorreo({ para: usuario.correo, asunto: 'Nuevo inicio de sesión en tu cuenta - Gold Metals App', texto, html, adjuntos })
    .catch((e) => console.error('[correo] No se pudo enviar el aviso de inicio de sesión nuevo:', e.message));
}

module.exports = { avisarCambioContrasena, avisarInicioNuevo, describirNavegador };
