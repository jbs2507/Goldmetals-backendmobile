// Seguridad por dirección de internet (IP) y contra spam. Todo en memoria, igual que el resto de límites (ver utils/limitador.js).
//  1. Lista negra manual (IPS_BLOQUEADAS en el .env): esas IPs reciben 403 siempre.
//  2. Tope general de peticiones por IP cada minuto (LIMITE_API_POR_MIN): frena inundaciones y bots.
//  3. Bloqueo automático: una IP que choca varias veces con el tope, o que anda probando rutas que no existen (escáneres),
//     queda bloqueada 30 minutos. Las IPs de IPS_PERMITIDAS se saltan los puntos 2 y 3.
//  4. Anti-spam de correos: por cada correo, máximo 10 pedidos de enlace/código por hora aunque vengan de IPs distintas
//     (el tope por IP de cada ruta no ve ese caso), para que nadie llene la bandeja de otra persona. Cuenta igual exista o no el correo (no delata cuáles existen).
const env = require('../config/env');
const { ForbiddenError, TooManyRequestsError } = require('../errors');
const { limitarPeticiones, crearBloqueador, textoEspera, ipDe } = require('../utils/limitador');
const seguridad = require('../services/seguridadService');

const MINUTO = 60 * 1000;

// ---------- Utilidades de IP ----------
/** "::ffff:1.2.3.4" -> "1.2.3.4"; el resto se deja en minúsculas. */
const normalizarIp = (ip) => String(ip || '').trim().toLowerCase().replace(/^::ffff:/, '');

const ipv4ANumero = (ip) => {
  const p = ip.split('.');
  if (p.length !== 4) return null;
  let n = 0;
  for (const parte of p) {
    if (!/^\d{1,3}$/.test(parte) || Number(parte) > 255) return null;
    n = n * 256 + Number(parte);
  }
  return n;
};

/** Convierte una entrada de la lista ("1.2.3.4", "1.2.3.0/24", "::1") en una función que dice si una IP coincide. */
function compilarEntrada(texto) {
  const [base, bits] = String(texto).split('/');
  const ipBase = normalizarIp(base);
  if (bits === undefined) return (ip) => ip === ipBase;
  const numBase = ipv4ANumero(ipBase);
  const b = Number(bits);
  if (numBase === null || !Number.isInteger(b) || b < 0 || b > 32) return () => false; // entrada inválida: no coincide con nada
  const tam = 2 ** (32 - b);
  const inicio = Math.floor(numBase / tam) * tam;
  return (ip) => {
    const n = ipv4ANumero(ip);
    return n !== null && n >= inicio && n < inicio + tam;
  };
}

const compilarLista = (lista) => lista.map(compilarEntrada);
// Se leen del env en cada petición solo si cambió la lista (en las pruebas se reasignan); así no se recompila a cada paso.
let cacheLista = null;
const listas = () => {
  const firma = `${env.IPS_BLOQUEADAS.join(',')}#${env.IPS_PERMITIDAS.join(',')}`;
  if (!cacheLista || cacheLista.firma !== firma) {
    cacheLista = { firma, bloqueadas: compilarLista(env.IPS_BLOQUEADAS), permitidas: compilarLista(env.IPS_PERMITIDAS) };
  }
  return cacheLista;
};
const coincide = (fns, ip) => fns.some((f) => f(ip));

// ---------- Bloqueo por IP + tope general ----------
const porAbuso = crearBloqueador({ max: 10, ventanaMs: 10 * MINUTO, bloqueoMs: 30 * MINUTO });
const topeGeneral = limitarPeticiones({
  max: env.LIMITE_API_POR_MIN,
  ventanaMs: MINUTO,
  mensaje: 'Demasiadas solicitudes desde tu conexión.',
});

/** Suma un punto de abuso a la IP; al quedar bloqueada se deja constancia en el registro de seguridad (una sola vez). */
function sumarAbuso(ip, motivo) {
  const estabaBloqueada = porAbuso.bloqueadoMs(ip) > 0;
  porAbuso.fallo(ip);
  if (!estabaBloqueada && porAbuso.bloqueadoMs(ip) > 0) seguridad.registrar('IP_BLOQUEADA', { ip, detalle: { motivo, minutos: 30 } });
}

function seguridadIp(req, res, next) {
  const ip = normalizarIp(ipDe(req));
  const { bloqueadas, permitidas } = listas();

  if (coincide(bloqueadas, ip)) {
    return next(new ForbiddenError('Tu dirección de internet no tiene acceso a este servicio.'));
  }
  if (coincide(permitidas, ip)) return next();

  const espera = porAbuso.bloqueadoMs(ip);
  if (espera > 0) {
    const seg = Math.ceil(espera / 1000);
    return next(new TooManyRequestsError(`Tu conexión fue bloqueada temporalmente por actividad sospechosa. Intenta de nuevo en ${textoEspera(seg)}.`, seg));
  }

  // Un escáner que prueba rutas inexistentes: sin ruta que coincida y respuesta 404.
  res.on('finish', () => {
    if (res.statusCode === 404 && !req.route) sumarAbuso(ip, 'ruta_inexistente');
  });

  if (req.path === '/health' || req.path.startsWith('/health/')) return next(); // los chequeos del hosting no cuentan para el tope
  return topeGeneral(req, res, (err) => {
    if (err) sumarAbuso(ip, 'tope_de_peticiones'); // chocar con el tope también suma hacia el bloqueo automático
    next(err);
  });
}

// ---------- Anti-spam de correos ----------
const porCorreo = crearBloqueador({ max: 10, ventanaMs: 60 * MINUTO, bloqueoMs: 60 * MINUTO });

/** Para las rutas públicas que mandan un correo (olvidé mi contraseña, reenviar código). */
function limitarEnviosPorCorreo(req, res, next) {
  const correo = req.body && typeof req.body.correo === 'string' ? req.body.correo.trim().toLowerCase() : null;
  if (!correo) return next(); // sin correo la validación responde 400 y no manda nada
  const espera = porCorreo.bloqueadoMs(correo);
  if (espera > 0) {
    const seg = Math.ceil(espera / 1000);
    return next(new TooManyRequestsError(`Ya se pidieron varios correos para esta cuenta. Revisa tu bandeja (y el spam) o intenta de nuevo en ${textoEspera(seg)}.`, seg));
  }
  porCorreo.fallo(correo); // aquí "fallo" = una petición más; con la décima queda bloqueado
  return next();
}

module.exports = { seguridadIp, limitarEnviosPorCorreo, normalizarIp };
