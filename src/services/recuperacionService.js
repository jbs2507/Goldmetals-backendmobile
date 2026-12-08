const crypto = require('node:crypto');
const Usuario = require('../models/Usuario');
const RecuperacionContrasena = require('../models/RecuperacionContrasena');
const { ci } = require('../models/criterios');
const { transaccion } = require('../config/db');
const env = require('../config/env');
const { hashPassword } = require('../utils/passwordUtils');
const { firmarTokenConVencimiento, huellaContrasena } = require('../utils/jwtUtils');
const mailer = require('../utils/mailer');
const { correoRecuperacion } = require('../utils/plantillasCorreo');
const urlWeb = require('../utils/urlWeb');
const { avisarCambioContrasena } = require('./avisoSeguridad');
const { levantarBloqueo } = require('../middlewares/protegerLogin');
const cacheContexto = require('../utils/cacheContexto');
const usuarioService = require('./usuarioService');
const { ValidationError, NotFoundError, ForbiddenError } = require('../errors');

const VIDA_TOKEN_MS = 30 * 60 * 1000; // el enlace sirve 30 minutos
const ESPERA_ENTRE_ENVIOS_MS = 60 * 1000; // no se manda otro enlace antes de un minuto
const MENSAJE = 'Si el correo está registrado, te enviamos un enlace para restablecer la contraseña. Revisa tu bandeja de entrada.';

const sha256 = (t) => crypto.createHash('sha256').update(t).digest('hex');

/**
 * "Olvidé mi contraseña". Responde SIEMPRE lo mismo, exista o no el correo, para no revelar qué correos están registrados.
 * En la base solo queda el hash del token; el token real viaja únicamente en el enlace del correo.
 */
async function solicitar(correo) {
  const usuario = await Usuario.findOne({ correo: ci(correo) });
  if (usuario && usuario.estado === 'ACTIVO') {
    const previos = (await RecuperacionContrasena.findAll({ id_usuario: usuario.id_usuario, usado: false }))
      .filter((r) => new Date(r.fecha_expiracion).getTime() > Date.now());
    const reciente = previos.some((r) => Date.now() - new Date(r.fecha_creacion).getTime() < ESPERA_ENTRE_ENVIOS_MS);

    if (!reciente) {
      const token = crypto.randomBytes(32).toString('hex');
      await transaccion(async () => {
        for (const r of previos) await RecuperacionContrasena.update(r.id_recuperacion, { usado: true }); // solo vale el último enlace
        await RecuperacionContrasena.create({
          id_usuario: usuario.id_usuario,
          token_hash: sha256(token),
          fecha_creacion: new Date().toISOString(),
          fecha_expiracion: new Date(Date.now() + VIDA_TOKEN_MS).toISOString(),
          usado: false,
        });
      });
      // Sin await: enviar el correo (SMTP) tarda segundos y no hay por qué hacer esperar a la persona.
      // Además, así la respuesta tarda igual exista o no el correo.
      const { html, texto, adjuntos } = correoRecuperacion({
        nombre: usuario.nombre_completo,
        enlace: `${urlWeb()}/restablecer-clave?token=${token}`,
        minutos: VIDA_TOKEN_MS / 60000,
      });
      mailer.enviarCorreo({
        para: usuario.correo,
        asunto: 'Restablece tu contraseña - Gold Metals App',
        texto,
        html,
        adjuntos,
      }).catch((e) => console.error('[correo] No se pudo enviar:', e.message));
    }
  }
  return { mensaje: MENSAJE };
}

/** Busca el enlace y a quién pertenece. Lanza el mismo error si no existe, ya se usó, venció o la cuenta ya no está activa. */
async function buscarEnlaceVigente(token) {
  const invalido = new ValidationError('Hay datos inválidos', [{ campo: 'token', mensaje: 'El enlace no es válido o ya venció. Solicita uno nuevo.' }]);
  const registro = await RecuperacionContrasena.findOne({ token_hash: sha256(token) });
  if (!registro || registro.usado || new Date(registro.fecha_expiracion).getTime() <= Date.now()) throw invalido;

  const usuario = await Usuario.findById(registro.id_usuario);
  if (!usuario || usuario.estado !== 'ACTIVO') throw invalido;
  return { registro, usuario };
}

/** La pantalla del enlace pregunta de quién es antes de mostrar el formulario. No gasta el enlace. */
async function verificarEnlace(token) {
  const { usuario } = await buscarEnlaceVigente(token);
  return { nombre: usuario.nombre_completo };
}

/** Cambia la contraseña con el token del correo. El token sirve una sola vez. */
async function restablecer({ token, contrasena }) {
  const { registro, usuario } = await buscarEnlaceVigente(token);

  const hash = await hashPassword(contrasena);
  await transaccion(async () => {
    await Usuario.update(usuario.id_usuario, { contrasena: hash, intentos_fallidos: 0, bloqueado_hasta: null });
    await RecuperacionContrasena.update(registro.id_recuperacion, { usado: true });
  });
  cacheContexto.invalidar(usuario.id_usuario);
  levantarBloqueo(usuario.correo); // si se había bloqueado por intentos fallidos, ya recuperó el acceso
  avisarCambioContrasena(usuario, 'recuperacion');
  return { mensaje: 'Contraseña actualizada. Ya puedes iniciar sesión.' };
}

/** El administrador le pone una contraseña nueva a otro usuario (por ejemplo, si no tiene correo para recuperarla). */
async function restablecerPorAdmin(idUsuario, contrasena, quienPide, sesion) {
  const usuario = await Usuario.findById(idUsuario);
  if (!usuario) throw new NotFoundError('Usuario no encontrado');
  if (quienPide.id_usuario !== usuario.id_usuario && (await usuarioService.usuarioProtegido(usuario))) {
    throw new ForbiddenError('La contraseña de un Administrador solo la cambia su dueño (o con npm run crear-admin)');
  }
  const hash = await hashPassword(contrasena);
  await Usuario.update(idUsuario, { contrasena: hash, intentos_fallidos: 0, bloqueado_hasta: null });
  cacheContexto.invalidar(idUsuario);
  avisarCambioContrasena(usuario, quienPide.id_usuario === idUsuario ? 'perfil' : 'admin');
  // Las sesiones abiertas de ese usuario dejan de servir. Si se la cambió a sí mismo, su sesión sigue con un token nuevo.
  const respuesta = { mensaje: `Contraseña de ${usuario.correo} actualizada.` };
  if (quienPide.id_usuario === idUsuario && sesion) {
    respuesta.token = firmarTokenConVencimiento({ sub: idUsuario, rol: quienPide.rol, pv: huellaContrasena(hash), sv: usuario.sesion_version || 0 }, sesion.exp);
  }
  return respuesta;
}

module.exports = { solicitar, verificarEnlace, restablecer, restablecerPorAdmin, MENSAJE };
