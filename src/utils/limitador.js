// Límites de intentos, en memoria (sin base de datos ni paquetes extra).
//  - limitarPeticiones: tope de peticiones por dirección de internet en una ventana de tiempo.
//  - crearBloqueador: cuenta los FALLOS (ej. contraseña incorrecta) y, al llegar al tope, bloquea esa clave un rato.
// Viven en la memoria del servidor: al reiniciarlo se borran, y si algún día hay varios servidores, cada uno cuenta aparte.
// Las pruebas automáticas lo tienen apagado (activo=false) salvo las que lo encienden a propósito.
const env = require('../config/env');
const { TooManyRequestsError } = require('../errors');

let activo = env.NODE_ENV !== 'test';
const mapas = new Set();
const MAX_ENTRADAS = 20000;

function nuevoMapa() {
  const m = new Map();
  mapas.add(m);
  return m;
}

// Limpieza periódica: lo vencido se olvida, para que la memoria no crezca.
const reloj = setInterval(() => {
  const ahora = Date.now();
  for (const m of mapas) for (const [k, v] of m) if (v.vence <= ahora) m.delete(k);
}, 10 * 60 * 1000);
reloj.unref();

function acotar(m) {
  if (m.size <= MAX_ENTRADAS) return;
  for (const k of m.keys()) { // las más viejas primero
    m.delete(k);
    if (m.size <= MAX_ENTRADAS * 0.9) break;
  }
}

const textoEspera = (seg) => (seg < 60 ? `${Math.max(seg, 1)} segundos` : `${Math.ceil(seg / 60)} minuto${Math.ceil(seg / 60) === 1 ? '' : 's'}`);
const ipDe = (req) => req.ip || (req.socket && req.socket.remoteAddress) || 'desconocida';

/** Middleware: deja pasar hasta `max` peticiones por IP cada `ventanaMs`; las demás reciben 429. */
function limitarPeticiones({ max, ventanaMs, mensaje = 'Demasiadas solicitudes. Espera unos minutos e intenta de nuevo.' }) {
  const m = nuevoMapa();
  return (req, res, next) => {
    if (!activo) return next();
    const ahora = Date.now();
    const clave = ipDe(req);
    let e = m.get(clave);
    if (!e || e.vence <= ahora) {
      e = { n: 0, vence: ahora + ventanaMs };
      m.set(clave, e);
      acotar(m);
    }
    e.n += 1;
    if (e.n > max) {
      const seg = Math.ceil((e.vence - ahora) / 1000);
      return next(new TooManyRequestsError(`${mensaje} (reintenta en ${textoEspera(seg)})`, seg));
    }
    return next();
  };
}

/** Cuenta fallos por clave; al llegar a `max` dentro de la ventana, bloquea la clave `bloqueoMs`. */
function crearBloqueador({ max, ventanaMs, bloqueoMs }) {
  const m = nuevoMapa();
  return {
    /** Milisegundos que le faltan al bloqueo (0 = no está bloqueada). */
    bloqueadoMs(clave) {
      if (!activo) return 0;
      const e = m.get(clave);
      if (!e || !e.hasta) return 0;
      const falta = e.hasta - Date.now();
      if (falta <= 0) { m.delete(clave); return 0; }
      return falta;
    },
    fallo(clave) {
      if (!activo) return;
      const ahora = Date.now();
      let e = m.get(clave);
      if (!e || e.vence <= ahora) {
        e = { n: 0, vence: ahora + ventanaMs, hasta: 0 };
        m.set(clave, e);
        acotar(m);
      }
      e.n += 1;
      if (e.n >= max) {
        e.hasta = ahora + bloqueoMs;
        e.vence = e.hasta; // la entrada vive lo que dura el bloqueo
      }
    },
    exito(clave) { m.delete(clave); },
    /** Olvida todas las claves que empiezan así (ej. "correo|" sin importar la IP). */
    olvidarPrefijo(prefijo) { for (const k of m.keys()) if (k.startsWith(prefijo)) m.delete(k); },
  };
}

/** Para las pruebas. */
function configurar({ activo: a }) { activo = Boolean(a); }
function reiniciar() { for (const m of mapas) m.clear(); }

module.exports = { limitarPeticiones, crearBloqueador, textoEspera, ipDe, configurar, reiniciar };
