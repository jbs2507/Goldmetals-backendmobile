const { AppError, ValidationError } = require('../errors');
const { hoyISO } = require('../utils/fechaUtils');

/**
 * Tasa de cambio (dólares → pesos) para el formulario de compras: la TRM oficial que certifica la Superintendencia Financiera
 * de Colombia y publica en datos.gov.co (conjunto 32sa-8pi3). Para una fecha se toma la TRM que estaba vigente ese día
 * (la última cuya vigencia empezó en esa fecha o antes: los fines de semana y festivos rige la del último día hábil).
 * Se guarda en memoria unas horas para no consultar cada vez; si la fuente no responde, la web deja escribir la tasa a mano.
 */
const URL_TRM = 'https://www.datos.gov.co/resource/32sa-8pi3.json';
const FUENTE = 'TRM — Superintendencia Financiera de Colombia';
const VIGENCIA_CACHE_MS = 6 * 60 * 60 * 1000;
const ESPERA_MS = 6000;

const cache = new Map(); // fecha -> { expira, dato }

const fechaValida = (t) => /^\d{4}-\d{2}-\d{2}$/.test(t) && new Date(`${t}T00:00:00Z`).toISOString().slice(0, 10) === t;

/** { fecha, valor, vigente_desde, fuente } de la TRM para esa fecha (hoy si no se indica; nunca una fecha futura). */
async function obtener(fechaTexto) {
  const hoy = hoyISO();
  let fecha = typeof fechaTexto === 'string' && fechaTexto.trim() ? fechaTexto.trim() : hoy;
  if (!fechaValida(fecha)) throw new ValidationError('Hay datos inválidos', [{ campo: 'fecha', mensaje: 'La fecha debe tener el formato AAAA-MM-DD' }]);
  if (fecha > hoy) fecha = hoy;

  const guardado = cache.get(fecha);
  if (guardado && guardado.expira > Date.now()) return guardado.dato;

  const consulta = new URLSearchParams({
    $select: 'valor,vigenciadesde',
    $where: `vigenciadesde <= '${fecha}T23:59:59.999'`,
    $order: 'vigenciadesde DESC',
    $limit: '1',
  });
  let filas;
  try {
    const r = await fetch(`${URL_TRM}?${consulta}`, { signal: AbortSignal.timeout(ESPERA_MS), headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    filas = await r.json();
  } catch (e) {
    throw new AppError('No se pudo consultar la tasa de cambio. Escríbela manualmente.', 503, 'TASA_NO_DISPONIBLE');
  }
  const valor = Array.isArray(filas) && filas[0] ? Number(filas[0].valor) : NaN;
  if (!Number.isFinite(valor) || valor <= 0) {
    throw new AppError('No hay tasa de cambio publicada para esa fecha. Escríbela manualmente.', 503, 'TASA_NO_DISPONIBLE');
  }
  const dato = { fecha, valor, vigente_desde: String(filas[0].vigenciadesde || '').slice(0, 10) || null, fuente: FUENTE };
  cache.set(fecha, { expira: Date.now() + VIGENCIA_CACHE_MS, dato });
  return dato;
}

const limpiarCache = () => cache.clear();

module.exports = { obtener, limpiarCache };
