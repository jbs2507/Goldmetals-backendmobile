// Frena los intentos de adivinar contraseñas en el login.
// Solo cuentan los fallos de credenciales (401). Con 5 fallos seguidos para el mismo correo desde la misma dirección,
// o 15 para el mismo correo desde cualquier lugar, o 30 desde la misma dirección, se bloquea 15 minutos.
// Un login correcto borra el conteo de esa persona. Los correos que no existen cuentan igual (así no se delata cuáles existen).
const { crearBloqueador, textoEspera, ipDe } = require('../utils/limitador');
const { TooManyRequestsError } = require('../errors');

const QUINCE_MIN = 15 * 60 * 1000;
const porCorreoIp = crearBloqueador({ max: 5, ventanaMs: QUINCE_MIN, bloqueoMs: QUINCE_MIN });
const porCorreo = crearBloqueador({ max: 15, ventanaMs: QUINCE_MIN, bloqueoMs: QUINCE_MIN });
const porIp = crearBloqueador({ max: 30, ventanaMs: QUINCE_MIN, bloqueoMs: QUINCE_MIN });

const normalizar = (c) => String(c).trim().toLowerCase();

function protegerLogin(req, res, next) {
  const correo = req.body && typeof req.body.correo === 'string' ? normalizar(req.body.correo) : null;
  if (!correo) return next(); // sin correo la validación del login responde 400 y no cuenta

  const ip = ipDe(req);
  const kCorreoIp = `${correo}|${ip}`;
  const espera = Math.max(porCorreoIp.bloqueadoMs(kCorreoIp), porCorreo.bloqueadoMs(correo), porIp.bloqueadoMs(ip));
  if (espera > 0) {
    const seg = Math.ceil(espera / 1000);
    return next(new TooManyRequestsError(
      `Demasiados intentos fallidos. Por seguridad, espera ${textoEspera(seg)} o usa «¿Olvidaste tu contraseña?».`,
      seg
    ));
  }

  res.on('finish', () => {
    if (res.statusCode === 401) {
      porCorreoIp.fallo(kCorreoIp);
      porCorreo.fallo(correo);
      porIp.fallo(ip);
    } else if (res.statusCode === 200) {
      porCorreoIp.exito(kCorreoIp);
      porCorreo.exito(correo);
    }
  });
  return next();
}

/** Cuando la persona recupera su contraseña por correo, se le levanta el bloqueo. */
function levantarBloqueo(correo) {
  const c = normalizar(correo);
  porCorreo.exito(c);
  porCorreoIp.olvidarPrefijo(`${c}|`);
}

module.exports = { protegerLogin, levantarBloqueo };
