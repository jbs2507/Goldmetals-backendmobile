const TipoIdentificacion = require('../models/TipoIdentificacion');
const crearCacheRefrescante = require('../utils/cacheRefrescante');
const { ValidationError } = require('../errors');
const { DOCUMENTOS_POR_PERSONA } = require('../validators/documentoValidator');

// Los tipos de documento (NIT, CC...) son un catálogo fijo. Si la tabla está vacía o le falta alguno,
// se completan una sola vez (solo se AGREGAN los que faltan; nunca se modifica ni se borra nada).
let asegurado = null;

function asegurarCatalogo() {
  if (!asegurado) {
    asegurado = (async () => {
      // Una sola lectura (antes eran 8 consultas seguidas, una por cada tipo) y solo se crean los que falten.
      const existentes = new Set((await TipoIdentificacion.findAll()).map((t) => t.codigo));
      for (const t of TipoIdentificacion.CATALOGO_BASE) {
        if (!existentes.has(t.codigo)) await TipoIdentificacion.create(t);
      }
    })().catch((e) => {
      asegurado = null; // si falló, se reintenta en la próxima petición
      throw e;
    });
  }
  return asegurado;
}

async function listar({ persona } = {}) {
  await asegurarCatalogo();
  const todos = await TipoIdentificacion.findAll();
  const permitidos = DOCUMENTOS_POR_PERSONA[String(persona || '').toUpperCase()];
  return permitidos ? todos.filter((t) => permitidos.includes(t.codigo)) : todos;
}

// El catálogo casi nunca cambia: se guarda un minuto y se renueva por detrás (ver cacheRefrescante), así ninguna pantalla
// espera a releerlo (en pruebas, apagado).
const VIDA_MAPA_MS = require('../config/env').CATALOGOS_CACHE_MS;
const cacheMapa = crearCacheRefrescante(async () => {
  await asegurarCatalogo();
  return new Map((await TipoIdentificacion.findAll()).map((t) => [t.id_tipo_identificacion, t]));
}, VIDA_MAPA_MS);

const mapaPorId = () => cacheMapa.obtener();

/** Del código ("CC") al registro del catálogo; 400 si no existe. Usa el catálogo en memoria: no consulta la base en cada guardado. */
async function resolverCodigo(codigo, campo = 'tipo_documento') {
  await asegurarCatalogo();
  let tipo = [...(await mapaPorId()).values()].find((t) => t.codigo === codigo);
  if (!tipo) tipo = await TipoIdentificacion.findOne({ codigo }); // por si se agregó hace un momento y la copia aún no lo tiene
  if (!tipo) throw new ValidationError('Hay datos inválidos', [{ campo, mensaje: `El tipo de documento "${codigo}" no existe en el catálogo` }]);
  return tipo;
}

/** Agrega a la fila el código y el nombre del tipo de documento (la base solo guarda el id). */
function conTipo(fila, tipos) {
  const t = tipos.get(fila.id_tipo_identificacion);
  return { ...fila, tipo_documento: t ? t.codigo : null, tipo_documento_nombre: t ? t.nombre : null };
}

module.exports = { listar, mapaPorId, resolverCodigo, conTipo };
