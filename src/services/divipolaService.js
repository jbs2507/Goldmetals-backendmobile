const { ValidationError } = require('../errors');

/**
 * Departamentos y municipios de Colombia (DIVIPOLA del DANE, publicada en datos.gov.co, conjunto gdxc-w37w).
 * Es la misma plataforma de donde sale la TRM. Se pide una sola vez y se guarda en memoria 24 horas.
 *
 * Los departamentos siempre están disponibles: si la fuente no responde, se usa la lista de los 33 códigos DANE que va aquí
 * (casi nunca cambia). Los municipios solo salen de la fuente; si no responde, la web deja escribir el municipio a mano.
 */
const URL_DIVIPOLA = process.env.DIVIPOLA_API_URL || 'https://www.datos.gov.co/resource/gdxc-w37w.json';
const FUENTE = 'DIVIPOLA — DANE (datos.gov.co)';
const VIGENCIA_CACHE_MS = 24 * 60 * 60 * 1000;
const ESPERA_MS = 4000;

// Código DANE → nombre (con tildes y como se escribe normalmente). Sirve de respaldo y para nombrar bien a los departamentos.
const DEPARTAMENTOS_BASE = [
  ['05', 'Antioquia'], ['08', 'Atlántico'], ['11', 'Bogotá D.C.'], ['13', 'Bolívar'], ['15', 'Boyacá'], ['17', 'Caldas'],
  ['18', 'Caquetá'], ['19', 'Cauca'], ['20', 'Cesar'], ['23', 'Córdoba'], ['25', 'Cundinamarca'], ['27', 'Chocó'],
  ['41', 'Huila'], ['44', 'La Guajira'], ['47', 'Magdalena'], ['50', 'Meta'], ['52', 'Nariño'], ['54', 'Norte de Santander'],
  ['63', 'Quindío'], ['66', 'Risaralda'], ['68', 'Santander'], ['70', 'Sucre'], ['73', 'Tolima'], ['76', 'Valle del Cauca'],
  ['81', 'Arauca'], ['85', 'Casanare'], ['86', 'Putumayo'], ['88', 'San Andrés y Providencia'], ['91', 'Amazonas'],
  ['94', 'Guainía'], ['95', 'Guaviare'], ['97', 'Vaupés'], ['99', 'Vichada'],
].map(([codigo, nombre]) => ({ codigo, nombre }));

const NOMBRE_POR_CODIGO = new Map(DEPARTAMENTOS_BASE.map((d) => [d.codigo, d.nombre]));

const sinTildes = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const PEQUENAS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e']);

/** "SANTA ROSA DEL SUR" → "Santa Rosa del Sur" (la fuente viene en mayúsculas). */
function bonito(texto) {
  const palabras = String(texto || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  return palabras
    .map((p, i) => (i > 0 && PEQUENAS.has(p) ? p : p.replace(/(^|[-(])(\p{L})/gu, (m, a, b) => a + b.toUpperCase())))
    .join(' ');
}

const pad = (v, n) => String(v ?? '').trim().replace(/\.0+$/, '').padStart(n, '0');

let cache = null; // { expira, dato: { departamentos, municipios: Map(codigo → [nombres]), fuente } }

/** Lee las filas de la fuente y arma { departamentos, municipios }. Tolera pequeñas variaciones en el nombre de las columnas. */
function armar(filas) {
  const porDepto = new Map(); // codigo → Set de municipios
  const nombresFuente = new Map(); // codigo → nombre que trae la fuente
  for (const f of filas) {
    const codDpto = pad(f.cod_dpto ?? f.codigo_departamento ?? f.cod_depto, 2);
    const nomDpto = f.dpto ?? f.departamento ?? f.nom_dpto;
    const nomMpio = f.nom_mpio ?? f.municipio ?? f.nombre_municipio;
    if (!codDpto || codDpto === '00' || !nomMpio) continue;
    if (!porDepto.has(codDpto)) porDepto.set(codDpto, new Set());
    porDepto.get(codDpto).add(bonito(nomMpio));
    if (nomDpto && !nombresFuente.has(codDpto)) nombresFuente.set(codDpto, bonito(nomDpto));
  }
  if (porDepto.size === 0) return null;

  const municipios = new Map();
  const departamentos = [...porDepto.keys()].map((codigo) => {
    municipios.set(codigo, [...porDepto.get(codigo)].sort((a, b) => a.localeCompare(b, 'es')));
    return { codigo, nombre: NOMBRE_POR_CODIGO.get(codigo) || nombresFuente.get(codigo) || codigo };
  });
  departamentos.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  return { departamentos, municipios };
}

let renovando = null; // la renovación en curso (para no pedir lo mismo varias veces a la vez)

/** Pide la fuente y guarda el resultado. Siempre devuelve un dato (si la fuente falla, la lista de respaldo). */
async function traer() {
  let dato = null;
  try {
    const consulta = new URLSearchParams({ $select: 'cod_dpto,dpto,cod_mpio,nom_mpio', $limit: '5000' });
    const r = await fetch(`${URL_DIVIPOLA}?${consulta}`, { signal: AbortSignal.timeout(ESPERA_MS), headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const filas = await r.json();
    const armado = Array.isArray(filas) ? armar(filas) : null;
    if (armado) dato = { ...armado, fuente: FUENTE, completo: true };
  } catch (e) {
    dato = null;
  }
  if (dato) {
    cache = { expira: Date.now() + VIGENCIA_CACHE_MS, dato };
    return dato;
  }
  // Sin la fuente: si ya había datos completos se siguen usando un rato más; si no, solo los departamentos de respaldo (se reintenta pronto).
  if (cache && cache.dato.completo) {
    cache = { expira: Date.now() + 10 * 60 * 1000, dato: cache.dato };
    return cache.dato;
  }
  const respaldo = { departamentos: DEPARTAMENTOS_BASE, municipios: new Map(), fuente: 'Lista de departamentos DANE (sin conexión a datos.gov.co)', completo: false };
  cache = { expira: Date.now() + 2 * 60 * 1000, dato: respaldo };
  return respaldo;
}

const renovar = () => {
  if (!renovando) renovando = traer().finally(() => { renovando = null; });
  return renovando;
};

/** { departamentos: [{ codigo, nombre }], municipios: Map, fuente, completo } — completo = false si se usó la lista de respaldo. */
async function cargar() {
  if (cache && cache.expira > Date.now()) return cache.dato;
  // Venció pero hay datos completos guardados: se responde al instante con ellos y se renuevan por detrás (nadie espera).
  if (cache && cache.dato.completo) {
    renovar().catch(() => {});
    return cache.dato;
  }
  return renovar();
}

/** Calienta la memoria al arrancar el servidor (sin esperar a que alguien abra un formulario). */
const precalentar = () => renovar().catch(() => {});

/** Los 32 departamentos + Bogotá D.C., con su código DANE. */
async function departamentos() {
  const d = await cargar();
  return { fuente: d.fuente, municipios_disponibles: d.completo, departamentos: d.departamentos };
}

/** Municipios de un departamento (por código "05" o por nombre "Antioquia"). Lista vacía si la fuente no responde. */
async function municipios(departamento) {
  const buscado = String(departamento ?? '').trim();
  if (!buscado) throw new ValidationError('Hay datos inválidos', [{ campo: 'departamento', mensaje: 'Indica el departamento (código o nombre)' }]);
  const d = await cargar();
  const depto = d.departamentos.find((x) => x.codigo === buscado.padStart(2, '0') || sinTildes(x.nombre) === sinTildes(buscado));
  if (!depto) throw new ValidationError('Hay datos inválidos', [{ campo: 'departamento', mensaje: 'El departamento no existe' }]);
  return { departamento: depto, fuente: d.fuente, municipios_disponibles: d.completo, municipios: d.municipios.get(depto.codigo) || [] };
}

const limpiarCache = () => { cache = null; renovando = null; };

module.exports = { departamentos, municipios, precalentar, limpiarCache, bonito, DEPARTAMENTOS_BASE };
