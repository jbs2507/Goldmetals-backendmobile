const { AppError } = require('../errors');
const tasaCambioService = require('./tasaCambioService');

/**
 * Precio del oro en vivo para el módulo Leyes.
 *  - Oro (XAU) en dólares por onza troy: API pública y gratuita de gold-api.com (sin llave).
 *  - Dólar → pesos: la misma TRM oficial que ya usa el formulario de compras (tasaCambioService).
 *  - Precio del gramo 24k en pesos = (USD por onza ÷ 31,1034768 gramos por onza) × TRM.
 *  - Las demás leyes salen proporcionales a su pureza: 22k = 24k × 22/24, 18k = 24k × 18/24...
 * Se guarda en memoria 15 minutos. Si alguna fuente no responde, se avisa (503) y los precios se escriben a mano.
 *
 * Opcional (.env): ORO_PORCENTAJE_MERCADO (por defecto 100). Si compran por debajo del spot, pon por ejemplo 95: los precios
 * que se calculan quedan al 95 % del mercado.
 */
const URL_ORO = process.env.ORO_API_URL || 'https://api.gold-api.com/price/XAU';
const FUENTE_ORO = 'gold-api.com (XAU/USD) + TRM — Superintendencia Financiera de Colombia';
const GRAMOS_POR_ONZA_TROY = 31.1034768;
const VIGENCIA_CACHE_MS = 15 * 60 * 1000;
const ESPERA_MS = 4000;
const PAUSA_TRAS_FALLO_MS = 60 * 1000; // si la fuente falla, no se vuelve a intentar durante 1 minuto: la pantalla no espera de nuevo

let cache = null; // { expira, dato }
let fallo = null; // { hasta, error }: el último fallo, para responder al instante mientras dura la pausa

const porcentaje = () => {
  const p = Number(process.env.ORO_PORCENTAJE_MERCADO);
  return Number.isFinite(p) && p > 0 && p <= 200 ? p : 100;
};

/** Quilates de una ley a partir de su nombre ("24k", "18 K", "22kt", "21 quilates"); null si el nombre no los dice. */
function quilatesDe(nombre) {
  const m = /^\s*(\d{1,2}(?:[.,]\d+)?)\s*(?:k|kt|kl|quilates?)\s*$/i.exec(String(nombre || ''));
  if (!m) return null;
  const q = Number(m[1].replace(',', '.'));
  return q > 0 && q <= 24 ? q : null;
}

/** Precio por gramo (COP, entero) de una ley de `quilates` a partir del gramo 24k. */
const precioPorQuilates = (gramo24, quilates) => Math.round((gramo24 * quilates) / 24);

/** { precio_24k_gramo, oro_usd_onza, trm, actualizado, fuente, porcentaje } del mercado de hoy. */
async function obtener() {
  if (cache && cache.expira > Date.now()) return cache.dato;
  if (fallo && fallo.hasta > Date.now()) throw fallo.error;
  try {
    return await consultar();
  } catch (e) {
    fallo = { hasta: Date.now() + PAUSA_TRAS_FALLO_MS, error: e };
    throw e;
  }
}

async function consultar() {

  let usdOnza;
  let actualizado = null;
  try {
    const r = await fetch(URL_ORO, { signal: AbortSignal.timeout(ESPERA_MS), headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    usdOnza = Number(j && j.price);
    actualizado = (j && (j.updatedAt || j.timestamp)) || null;
  } catch (e) {
    throw new AppError('No se pudo consultar el precio del oro. Escribe los precios manualmente.', 503, 'ORO_NO_DISPONIBLE');
  }
  if (!Number.isFinite(usdOnza) || usdOnza <= 0) {
    throw new AppError('No se pudo consultar el precio del oro. Escribe los precios manualmente.', 503, 'ORO_NO_DISPONIBLE');
  }

  let trm;
  try {
    trm = (await tasaCambioService.obtener()).valor;
  } catch (e) {
    throw new AppError('No se pudo consultar la tasa de cambio para convertir el oro a pesos. Escribe los precios manualmente.', 503, 'TASA_NO_DISPONIBLE');
  }

  const pct = porcentaje();
  const dato = {
    precio_24k_gramo: Math.round(((usdOnza / GRAMOS_POR_ONZA_TROY) * trm * pct) / 100),
    oro_usd_onza: usdOnza,
    trm,
    porcentaje: pct,
    actualizado: actualizado ? String(actualizado) : null,
    consultado: new Date().toISOString(),
    fuente: FUENTE_ORO,
  };
  cache = { expira: Date.now() + VIGENCIA_CACHE_MS, dato };
  return dato;
}

const limpiarCache = () => { cache = null; fallo = null; };

module.exports = { obtener, limpiarCache, quilatesDe, precioPorQuilates, GRAMOS_POR_ONZA_TROY };
