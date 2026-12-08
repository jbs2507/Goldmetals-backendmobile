const crypto = require('node:crypto');
const Usuario = require('../models/Usuario');
const Empleado = require('../models/Empleado');
const VerificacionCodigo = require('../models/VerificacionCodigo');
const { ci } = require('../models/criterios');
const { transaccion } = require('../config/db');
const cacheContexto = require('../utils/cacheContexto');
const { hashPassword } = require('../utils/passwordUtils');
const mailer = require('../utils/mailer');
const urlWeb = require('../utils/urlWeb');
const { correoVerificacion } = require('../utils/plantillasCorreo');
const { ValidationError, ConflictoError, TooManyRequestsError } = require('../errors');

// ───────────────────────────────────────────────────────────────────────────────────────────────
// CONFIRMACIÓN DEL CORREO DE LOS USUARIOS QUE CREA EL ADMINISTRADOR (empleados con acceso)
//
// Usa la tabla verificacion_codigo (correo, codigo_autorizacion, estado, intentos, fecha_creacion, fecha_expiracion):
//  - Al crear al empleado, su usuario nace INACTIVO y aquí se guarda una fila PENDIENTE con un código de 6 dígitos
//    que se le manda al correo. Mientras exista una fila PENDIENTE de ese correo, el usuario no se puede activar.
//  - Al escribir el código correcto, la fila pasa a VERIFICADO y el usuario queda ACTIVO (si su empleado está activo).
//  - Hay una sola fila PENDIENTE por correo: pedir otro código reutiliza esa fila (código nuevo, intentos en cero).
// ───────────────────────────────────────────────────────────────────────────────────────────────

const MINUTOS_VIDA = Math.max(1, Number(process.env.VERIFICACION_MINUTOS) || 30); // el código sirve 30 minutos
const VIDA_CODIGO_MS = MINUTOS_VIDA * 60 * 1000;
const MAX_INTENTOS = 5; // con 5 códigos equivocados el código se anula y hay que pedir otro
const ESPERA_ENTRE_ENVIOS_MS = 60 * 1000; // no se manda otro código antes de un minuto

const MENSAJE_REENVIO = 'Si el correo tiene una confirmación pendiente, te enviamos un código nuevo. Revisa tu bandeja de entrada.';
const MENSAJE_INVALIDO = 'El código no es válido o ya venció. Pide uno nuevo.';

const invalido = (mensaje) => new ValidationError('Hay datos inválidos', [{ campo: 'codigo', mensaje }]);
const normalizar = (correo) => String(correo || '').trim().toLowerCase();

/** Código de 6 dígitos (con ceros a la izquierda) sacado de un generador seguro. */
const generarCodigo = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

function codigosIguales(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** La fila PENDIENTE de ese correo (o null si el correo no tiene una confirmación pendiente). */
async function pendiente(correo) {
  if (!normalizar(correo)) return null;
  return VerificacionCodigo.findOne({ correo: ci(correo), estado: 'PENDIENTE' });
}

/** Los correos (en minúscula) que tienen una confirmación pendiente: una sola consulta para marcar listas enteras. */
async function correosPendientes() {
  const filas = await VerificacionCodigo.findAll({ estado: 'PENDIENTE' });
  return new Set(filas.map((f) => normalizar(f.correo)));
}

/**
 * Deja un código nuevo PENDIENTE para ese correo (solo base de datos, no manda el correo: eso va en enviar).
 * Si ya había uno pendiente se reutiliza la fila, así el código anterior deja de servir.
 */
async function emitir(correo) {
  const codigo = generarCodigo();
  const ahora = Date.now();
  const datos = {
    codigo_autorizacion: codigo,
    intentos: 0,
    fecha_creacion: new Date(ahora).toISOString(),
    fecha_expiracion: new Date(ahora + VIDA_CODIGO_MS).toISOString(),
  };
  const previa = await pendiente(correo);
  if (previa) await VerificacionCodigo.update(previa.id_verificacion, datos);
  else await VerificacionCodigo.create({ correo: normalizar(correo), estado: 'PENDIENTE', ...datos });
  return { codigo, minutos: MINUTOS_VIDA };
}

/** Manda el código por correo. Devuelve { enviado } (false si no hay correo configurado: en desarrollo el mensaje sale en la consola del backend). */
async function enviar({ nombre, correo, codigo }) {
  const { html, texto, adjuntos } = correoVerificacion({
    nombre,
    codigo,
    minutos: MINUTOS_VIDA,
    enlace: `${urlWeb()}/verificar-correo?correo=${encodeURIComponent(normalizar(correo))}`,
  });
  return mailer.enviarCorreo({ para: normalizar(correo), asunto: 'Confirma tu correo - Gold Metals App', texto, html, adjuntos });
}

/** Olvida todo lo que haya de ese correo (al eliminar el usuario o cambiar su correo). */
async function cancelar(correo) {
  if (!normalizar(correo)) return 0;
  return VerificacionCodigo.removeWhere({ correo: ci(correo) });
}

/**
 * La persona escribe el código que le llegó. Si es correcto, el correo queda confirmado y su usuario se activa
 * (salvo que su empleado esté inactivo: entonces solo queda confirmado y se activa cuando lo reactiven).
 * Si además manda `contrasena`, esa pasa a ser su contraseña (la que puso el administrador al crearlo queda reemplazada); solo se
 * guarda cuando el código es correcto. Todos los fallos dicen lo mismo, para no revelar qué correos existen.
 */
async function verificar({ correo, codigo, contrasena = null }) {
  const fila = await pendiente(correo);
  if (!fila) throw invalido(MENSAJE_INVALIDO);
  if (new Date(fila.fecha_expiracion).getTime() <= Date.now()) throw invalido(MENSAJE_INVALIDO);
  if (fila.intentos >= MAX_INTENTOS) throw invalido('Superaste los intentos permitidos. Pide un código nuevo.');

  if (!codigosIguales(fila.codigo_autorizacion, codigo)) {
    const intentos = fila.intentos + 1;
    await VerificacionCodigo.update(fila.id_verificacion, { intentos });
    const quedan = MAX_INTENTOS - intentos;
    throw invalido(
      quedan > 0
        ? `El código no es correcto. Te quedan ${quedan} intento${quedan === 1 ? '' : 's'}.`
        : 'Superaste los intentos permitidos. Pide un código nuevo.'
    );
  }

  const usuario = await Usuario.findOne({ correo: ci(correo) });
  if (!usuario) {
    await cancelar(correo); // el usuario ya no existe: no queda nada que confirmar
    throw invalido(MENSAJE_INVALIDO);
  }

  const empleado = await Empleado.findOne({ id_usuario: usuario.id_usuario });
  const activar = !empleado || empleado.estado === 'ACTIVO';
  const hash = contrasena ? await hashPassword(contrasena) : null;
  await transaccion(async () => {
    await VerificacionCodigo.update(fila.id_verificacion, { estado: 'VERIFICADO' });
    const cambios = {};
    if (activar && usuario.estado !== 'ACTIVO') cambios.estado = 'ACTIVO';
    if (hash) Object.assign(cambios, { contrasena: hash, intentos_fallidos: 0 });
    if (Object.keys(cambios).length) await Usuario.update(usuario.id_usuario, cambios);
  });
  cacheContexto.invalidar(usuario.id_usuario);

  const conClave = hash ? ' Tu contraseña quedó guardada.' : '';
  return {
    mensaje: activar
      ? `Correo confirmado.${conClave} Tu cuenta ya está activa: inicia sesión.`
      : `Correo confirmado.${conClave} Tu cuenta se activará cuando el administrador reactive tu vinculación.`,
  };
}

/**
 * El administrador confirma el correo de un usuario SIN que escriba el código (por ejemplo, cuando no puede entrar a su correo).
 * Hace lo mismo que verificar: la fila pasa a VERIFICADO y el usuario queda ACTIVO (salvo que su empleado esté inactivo).
 */
async function confirmarPorAdmin(usuario) {
  const fila = await pendiente(usuario.correo);
  if (!fila) throw new ConflictoError('Este usuario no tiene una confirmación de correo pendiente');

  const empleado = await Empleado.findOne({ id_usuario: usuario.id_usuario });
  const activar = !empleado || empleado.estado === 'ACTIVO';
  await transaccion(async () => {
    await VerificacionCodigo.update(fila.id_verificacion, { estado: 'VERIFICADO' });
    if (activar && usuario.estado !== 'ACTIVO') await Usuario.update(usuario.id_usuario, { estado: 'ACTIVO' });
  });
  cacheContexto.invalidar(usuario.id_usuario);

  return {
    activado: activar,
    mensaje: activar
      ? `Correo de ${usuario.correo} confirmado. El usuario ya está activo y puede iniciar sesión.`
      : `Correo de ${usuario.correo} confirmado. Su cuenta se activará cuando reactives su vinculación como empleado.`,
  };
}

/**
 * "No me llegó el código" (pantalla pública). Responde SIEMPRE lo mismo, exista o no el correo.
 * Como en recuperación, el envío no se espera: así la respuesta tarda igual en todos los casos.
 */
async function reenviarPublico(correo) {
  const [usuario, fila] = await Promise.all([Usuario.findOne({ correo: ci(correo) }), pendiente(correo)]);
  if (usuario && fila && Date.now() - new Date(fila.fecha_creacion).getTime() >= ESPERA_ENTRE_ENVIOS_MS) {
    const { codigo } = await emitir(correo);
    enviar({ nombre: usuario.nombre_completo, correo: usuario.correo, codigo })
      .catch((e) => console.error('[correo] No se pudo enviar el código de confirmación:', e.message));
  }
  return { mensaje: MENSAJE_REENVIO };
}

/** El administrador reenvía el código a un usuario pendiente. Aquí sí se dice qué pasó (quien pide ya inició sesión). */
async function reenviarPorAdmin(usuario) {
  const fila = await pendiente(usuario.correo);
  if (!fila) throw new ConflictoError('Este usuario no tiene una confirmación de correo pendiente');
  const espera = ESPERA_ENTRE_ENVIOS_MS - (Date.now() - new Date(fila.fecha_creacion).getTime());
  if (espera > 0) {
    const seg = Math.ceil(espera / 1000);
    throw new TooManyRequestsError(`Acabas de enviar un código. Espera ${seg} segundo${seg === 1 ? '' : 's'} para enviar otro.`, seg);
  }
  const { codigo } = await emitir(usuario.correo);
  const { enviado } = await enviar({ nombre: usuario.nombre_completo, correo: usuario.correo, codigo });
  return {
    enviado,
    mensaje: enviado
      ? `Código enviado a ${usuario.correo}.`
      : 'El código se generó, pero el servidor no tiene el correo configurado (SMTP), así que no salió ningún mensaje.',
  };
}

module.exports = {
  MINUTOS_VIDA, MAX_INTENTOS, MENSAJE_REENVIO,
  pendiente, correosPendientes, emitir, enviar, cancelar, verificar, confirmarPorAdmin, reenviarPublico, reenviarPorAdmin,
};
