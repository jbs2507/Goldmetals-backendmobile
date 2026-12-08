// Registro de eventos de seguridad (quién, cuándo, desde dónde) y consulta para el administrador.
// Registrar NUNCA hace fallar ni demora la operación que lo pidió: se guarda por detrás y, si falla, solo queda en el log del servidor.
const crypto = require('node:crypto');
const db = require('../config/db');
const env = require('../config/env');
const EventoSeguridad = require('../models/EventoSeguridad');
const { ipDe } = require('../utils/limitador');

const pendientes = new Set();

const normalizarIp = (ip) => String(ip || '').trim().toLowerCase().replace(/^::ffff:/, '');
const recortar = (v, n) => (v == null ? null : String(v).slice(0, n));

/** Resumen de IP + navegador: sirve para saber si la persona ya había entrado antes desde ahí (sin guardar nada más). */
const huellaDe = (ip, agente) => crypto.createHash('sha256').update(`${normalizarIp(ip)}|${agente || ''}`).digest('hex').slice(0, 32);

/** De la petición saca la IP y el navegador. */
function origenDe(req) {
  if (!req) return { ip: null, agente: null };
  return { ip: normalizarIp(ipDe(req)), agente: recortar(req.headers && req.headers['user-agent'], 255) };
}

/**
 * Guarda un evento. tipo: LOGIN_OK, LOGIN_FALLIDO, CUENTA_BLOQUEADA, DOS_PASOS_FALLIDO, DOS_PASOS_ACTIVADO, DOS_PASOS_DESACTIVADO,
 * CONTRASENA_CAMBIADA, SESIONES_CERRADAS, IP_BLOQUEADA, USUARIO_CREADO... req y usuario son opcionales.
 */
function registrar(tipo, { req = null, usuario = null, correo = null, ip = null, detalle = null } = {}) {
  const o = origenDe(req);
  const fila = {
    fecha: new Date().toISOString(),
    tipo,
    id_usuario: usuario ? usuario.id_usuario : null,
    correo: recortar(correo || (usuario && usuario.correo), 150),
    ip: recortar(ip || o.ip, 64),
    agente: o.agente,
    huella: o.ip ? huellaDe(o.ip, o.agente) : null,
    detalle: detalle ? (env.DB_MODE === 'postgres' ? JSON.stringify(detalle) : detalle) : null,
  };
  const p = EventoSeguridad.create(fila)
    .catch((e) => console.error('[seguridad] No se pudo guardar el evento:', e.message))
    .finally(() => pendientes.delete(p));
  pendientes.add(p);
  return p;
}

/**
 * Un ingreso correcto: lo registra y, si la persona ya había entrado antes pero NUNCA con esta IP y este navegador,
 * llama a avisar({ ip, agente }) (un correo de "inicio de sesión desde un dispositivo nuevo"). Todo por detrás: no demora el login.
 */
function registrarIngreso(usuario, req, avisar) {
  const { ip, agente } = origenDe(req);
  const p = (async () => {
    const huella = huellaDe(ip, agente);
    const { conocido, tieneHistorial } = await conocidoParaUsuario(usuario.id_usuario, huella); // antes de guardar este ingreso
    await registrar('LOGIN_OK', { req, usuario });
    if (!conocido && tieneHistorial && avisar) avisar({ ip, agente });
  })()
    .catch((e) => console.error('[seguridad] No se pudo registrar el ingreso:', e.message))
    .finally(() => pendientes.delete(p));
  pendientes.add(p);
  return p;
}

/** Espera a que terminen de guardarse los eventos en curso (lo usan las pruebas). */
const vaciar = () => Promise.allSettled([...pendientes]);

/** ¿Esta persona ya había entrado antes con esta misma IP y navegador? tieneHistorial: ¿ha entrado alguna vez? */
async function conocidoParaUsuario(idUsuario, huella) {
  const [mismo, alguno] = await Promise.all([
    EventoSeguridad.findOne({ id_usuario: idUsuario, tipo: 'LOGIN_OK', huella }),
    EventoSeguridad.findOne({ id_usuario: idUsuario, tipo: 'LOGIN_OK' }),
  ]);
  return { conocido: Boolean(mismo), tieneHistorial: Boolean(alguno) };
}

/** Los eventos más recientes (primero los nuevos), con filtros opcionales: tipo, correo, ip, desde (fecha ISO). Máximo 500. */
async function listar({ tipo, correo, ip, desde, limite = 100 } = {}) {
  const tope = Math.min(Math.max(Number(limite) || 100, 1), 500);
  const f = {
    tipo: tipo ? String(tipo).toUpperCase() : null,
    correo: correo ? String(correo).trim().toLowerCase() : null,
    ip: ip ? normalizarIp(ip) : null,
    desde: desde ? new Date(desde) : null,
  };
  if (f.desde && Number.isNaN(f.desde.getTime())) f.desde = null;

  if (env.DB_MODE === 'postgres') {
    const cond = [];
    const val = [];
    if (f.tipo) { val.push(f.tipo); cond.push(`tipo = $${val.length}`); }
    if (f.correo) { val.push(f.correo); cond.push(`lower(correo) = $${val.length}`); }
    if (f.ip) { val.push(f.ip); cond.push(`ip = $${val.length}`); }
    if (f.desde) { val.push(f.desde.toISOString()); cond.push(`fecha >= $${val.length}`); }
    val.push(tope);
    const tabla = `"${env.DB_SCHEMA}"."eventos_seguridad"`;
    const r = await db.query(
      `SELECT id_evento, fecha, tipo, id_usuario, correo, ip, agente, detalle FROM ${tabla}${cond.length ? ` WHERE ${cond.join(' AND ')}` : ''} ORDER BY id_evento DESC LIMIT $${val.length}`,
      val
    );
    return r.rows;
  }
  const todos = await EventoSeguridad.findAll();
  return todos
    .filter((e) => (!f.tipo || e.tipo === f.tipo)
      && (!f.correo || String(e.correo || '').toLowerCase() === f.correo)
      && (!f.ip || e.ip === f.ip)
      && (!f.desde || new Date(e.fecha || 0) >= f.desde))
    .reverse()
    .slice(0, tope)
    .map(({ huella, ...resto }) => resto);
}

module.exports = { registrar, registrarIngreso, vaciar, huellaDe, origenDe, conocidoParaUsuario, listar };
