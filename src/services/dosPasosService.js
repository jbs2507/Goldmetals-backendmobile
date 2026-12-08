// Verificación en dos pasos (2FA) con app autenticadora (Google Authenticator, Microsoft Authenticator, Authy...).
// Es OPCIONAL: cada persona la activa en su perfil. Quien la tiene activa escribe, además de la contraseña, el código de 6 dígitos
// (o uno de sus códigos de respaldo, que sirven una sola vez).
const crypto = require('node:crypto');
const Usuario = require('../models/Usuario');
const cacheContexto = require('../utils/cacheContexto');
const { cifrar, descifrar } = require('../utils/cifrado');
const totp = require('../utils/totp');
const { compararPassword } = require('../utils/passwordUtils');
const seguridad = require('./seguridadService');
const { ValidationError, ConflictoError, NotFoundError } = require('../errors');

const CANTIDAD_RESPALDO = 8;
const ultimoContador = new Map(); // id_usuario -> último código usado (un mismo código no sirve dos veces)

const invalido = (campo, mensaje) => new ValidationError('Hay datos inválidos', [{ campo, mensaje }]);
const huellaCodigo = (c) => crypto.createHash('sha256').update(String(c).toUpperCase().replace(/[^A-Z0-9]/g, '')).digest('hex');
const leerLista = (texto) => { try { const l = JSON.parse(texto || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } };

/** Códigos de respaldo: se muestran UNA vez; en la base solo queda su huella. Formato ABCDE-FGHIJ. */
function nuevosCodigosRespaldo() {
  return Array.from({ length: CANTIDAD_RESPALDO }, () => {
    const c = totp.generarSecreto().slice(0, 10);
    return `${c.slice(0, 5)}-${c.slice(5)}`;
  });
}

async function cargar(idUsuario) {
  const u = await Usuario.findById(idUsuario);
  if (!u) throw new NotFoundError('Usuario no encontrado');
  return u;
}

async function exigirContrasena(usuario, contrasena) {
  if (typeof contrasena !== 'string' || !contrasena || !(await compararPassword(contrasena, usuario.contrasena))) {
    await Usuario.update(usuario.id_usuario, { intentos_fallidos: (usuario.intentos_fallidos || 0) + 1 });
    // 400 y no 401: un 401 haría que la web cierre la sesión como si el token hubiera vencido.
    throw invalido('contrasena', 'La contraseña no es correcta');
  }
}

/**
 * ¿El código sirve? Acepta el de 6 dígitos de la app o un código de respaldo (que se gasta al usarlo).
 * Lo usa el login y también desactivar.
 */
async function verificarSegundoPaso(usuario, codigo) {
  const c = String(codigo ?? '').trim();
  if (!c || !usuario.totp_secreto) return false;
  if (/^\d{3}\s?\d{3}$/.test(c)) {
    const secreto = descifrar(usuario.totp_secreto);
    if (!secreto) return false; // la clave de cifrado cambió: solo un administrador puede quitar la verificación (npm run quitar-2fa)
    const n = totp.verificar(secreto, c);
    if (n === null || (ultimoContador.get(usuario.id_usuario) ?? -1) >= n) return false;
    ultimoContador.set(usuario.id_usuario, n);
    return true;
  }
  const lista = leerLista(usuario.totp_recuperacion);
  const i = lista.indexOf(huellaCodigo(c));
  if (i < 0) return false;
  lista.splice(i, 1);
  await Usuario.update(usuario.id_usuario, { totp_recuperacion: JSON.stringify(lista) });
  return true;
}

async function estado(idUsuario) {
  const u = await cargar(idUsuario);
  return { activo: Boolean(u.totp_activo), codigos_respaldo_restantes: u.totp_activo ? leerLista(u.totp_recuperacion).length : 0 };
}

/** Paso 1: crea la clave y la devuelve para que la persona la agregue en su app. Todavía no queda activa. */
async function iniciar(idUsuario, { contrasena }) {
  const u = await cargar(idUsuario);
  if (u.totp_activo) throw new ConflictoError('Ya tienes la verificación en dos pasos activa. Desactívala primero si quieres configurarla de nuevo.');
  await exigirContrasena(u, contrasena);
  const secreto = totp.generarSecreto();
  await Usuario.update(idUsuario, { totp_secreto: cifrar(secreto), totp_activo: false, totp_recuperacion: null });
  return { secreto, uri: totp.uriOtpauth({ secreto, correo: u.correo }) };
}

/** Paso 2: la persona escribe el código que muestra su app; si coincide, queda activa y recibe sus códigos de respaldo. */
async function activar(idUsuario, { codigo }, req) {
  const u = await cargar(idUsuario);
  if (u.totp_activo) throw new ConflictoError('La verificación en dos pasos ya está activa.');
  const secreto = u.totp_secreto ? descifrar(u.totp_secreto) : null;
  if (!secreto) throw invalido('codigo', 'Primero inicia la configuración para obtener tu clave');
  const n = totp.verificar(secreto, codigo);
  if (n === null) throw invalido('codigo', 'El código no es correcto. Revisa que la hora de tu teléfono esté en automático.');
  ultimoContador.set(idUsuario, n);
  const codigos = nuevosCodigosRespaldo();
  await Usuario.update(idUsuario, { totp_activo: true, totp_recuperacion: JSON.stringify(codigos.map(huellaCodigo)) });
  cacheContexto.invalidar(idUsuario);
  seguridad.registrar('DOS_PASOS_ACTIVADO', { req, usuario: u });
  return { mensaje: 'Verificación en dos pasos activada. Guarda tus códigos de respaldo: no se vuelven a mostrar.', codigos_respaldo: codigos };
}

/** La persona la apaga: pide la contraseña y un código (de la app o de respaldo). */
async function desactivar(idUsuario, { contrasena, codigo }, req) {
  const u = await cargar(idUsuario);
  if (!u.totp_activo) throw new ConflictoError('La verificación en dos pasos no está activa.');
  await exigirContrasena(u, contrasena);
  if (!(await verificarSegundoPaso(u, codigo))) {
    await Usuario.update(idUsuario, { intentos_fallidos: (u.intentos_fallidos || 0) + 1 });
    throw invalido('codigo', 'El código no es correcto');
  }
  await Usuario.update(idUsuario, { totp_activo: false, totp_secreto: null, totp_recuperacion: null });
  ultimoContador.delete(idUsuario);
  cacheContexto.invalidar(idUsuario);
  seguridad.registrar('DOS_PASOS_DESACTIVADO', { req, usuario: u });
  return { mensaje: 'Verificación en dos pasos desactivada.' };
}

/** Un administrador (o el script quitar-2fa) la quita cuando alguien perdió su teléfono y sus códigos de respaldo. */
async function quitar(idUsuario, { req = null, actor = null } = {}) {
  const u = await cargar(idUsuario);
  await Usuario.update(idUsuario, { totp_activo: false, totp_secreto: null, totp_recuperacion: null });
  ultimoContador.delete(idUsuario);
  cacheContexto.invalidar(idUsuario);
  seguridad.registrar('DOS_PASOS_QUITADO', { req, usuario: u, detalle: actor ? { por: actor.correo } : { por: 'script' } });
  return { mensaje: `Verificación en dos pasos quitada a ${u.correo}.` };
}

module.exports = { estado, iniciar, activar, desactivar, quitar, verificarSegundoPaso };
