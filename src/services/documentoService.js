const Documento = require('../models/Documento');
const DocumentoArchivo = require('../models/DocumentoArchivo');
const TipoDocumento = require('../models/TipoDocumento');
const Proveedor = require('../models/Proveedor');
const Cliente = require('../models/Cliente');
const Compra = require('../models/Compra');
const Venta = require('../models/Venta');
const Pedido = require('../models/Pedido');
const Abono = require('../models/Abono');
const crearCacheRefrescante = require('../utils/cacheRefrescante');
const { transaccion } = require('../config/db');
const { ValidationError, NotFoundError } = require('../errors');

/**
 * Documentos (PDF) de los registros: se guardan en la base de datos (tabla documentos + documentos_archivo).
 * Cada documento pertenece a UN solo registro (la base lo exige). Para agregar otro dueño (compra, venta...) basta
 * una entrada más en DUENOS.
 */
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB, igual que la web

// Código (lo que manda la web) -> nombre en la tabla tipos_documento.
const TIPOS = {
  CAMARA_COMERCIO: 'Cámara de Comercio',
  RUT: 'RUT',
  RUCOM: 'RUCOM',
  CONTRATO: 'Contrato',
  CERTIFICADO_ORIGEN: 'Certificado de origen',
  RESULTADO_LABORATORIO: 'Resultado de laboratorio',
  FACTURA: 'Factura',
  COMPROBANTE_PAGO: 'Comprobante de pago',
  CERTIFICADO_ENTREGA: 'Certificado de entrega (10 %)',
};
const codigoDeNombre = (nombre) => Object.keys(TIPOS).find((c) => TIPOS[c] === nombre) || nombre;

const DUENOS = {
  proveedor: { campo: 'id_proveedor', modulo: 'proveedores', modelo: Proveedor, etiqueta: 'proveedor', tipos: ['CAMARA_COMERCIO', 'RUT', 'RUCOM'] },
  cliente: { campo: 'id_cliente', modulo: 'clientes', modelo: Cliente, etiqueta: 'cliente', tipos: ['CAMARA_COMERCIO', 'CONTRATO'] },
  compra: { campo: 'id_compra', modulo: 'compras', modelo: Compra, etiqueta: 'compra', tipos: ['CERTIFICADO_ORIGEN', 'RESULTADO_LABORATORIO', 'FACTURA'] },
  venta: { campo: 'id_venta', modulo: 'ventas', modelo: Venta, etiqueta: 'venta', tipos: ['FACTURA', 'RESULTADO_LABORATORIO'] },
  pedido: { campo: 'id_pedido', modulo: 'pedidos', modelo: Pedido, etiqueta: 'pedido', tipos: ['CERTIFICADO_ENTREGA'] },
  abono: { campo: 'id_pago', modulo: 'abonos', modelo: Abono, etiqueta: 'abono', tipos: ['COMPROBANTE_PAGO'] },
};

const invalido = (campo, mensaje) => new ValidationError('Hay datos inválidos', [{ campo, mensaje }]);

function configDe(dueno) {
  const cfg = DUENOS[dueno];
  if (!cfg) throw invalido('dueno', 'Los documentos pertenecen a un proveedor, un cliente, una compra, una venta, un pedido o un abono');
  return cfg;
}

/** Del documento guardado, a qué registro pertenece: { dueno, cfg, id }. */
function duenoDe(doc) {
  for (const [dueno, cfg] of Object.entries(DUENOS)) {
    if (doc[cfg.campo] !== null && doc[cfg.campo] !== undefined) return { dueno, cfg, id: doc[cfg.campo] };
  }
  throw new NotFoundError('Documento no encontrado');
}

const idsTipo = new Map(); // nombre -> id_tipo_documento (el catálogo no cambia mientras corre el servidor)
async function resolverTipo(codigo) {
  const nombre = TIPOS[codigo];
  if (!nombre) throw invalido('tipo', 'Tipo de documento no válido');
  if (idsTipo.has(nombre)) return idsTipo.get(nombre);
  let fila = await TipoDocumento.findOne({ nombre });
  if (!fila) {
    try {
      fila = await TipoDocumento.create({ nombre });
      cacheTipos.limpiar();
    } catch (e) {
      fila = await TipoDocumento.findOne({ nombre }); // otro lo creó a la vez
      if (!fila) throw e;
    }
  }
  idsTipo.set(nombre, fila.id_tipo_documento);
  return fila.id_tipo_documento;
}

const publico = (doc, nombreTipo) => ({
  id_documento: doc.id_documento,
  tipo: codigoDeNombre(nombreTipo),
  tipo_nombre: nombreTipo,
  nombre_archivo: doc.nombre_archivo,
  fecha_carga: doc.fecha_carga,
});

// Los nombres de tipo casi no cambian: se guardan un minuto y se renuevan por detrás (en pruebas, apagado).
const cacheTipos = crearCacheRefrescante(
  async () => new Map((await TipoDocumento.findAll()).map((t) => [t.id_tipo_documento, t.nombre])),
  require('../config/env').CATALOGOS_CACHE_MS,
);
const nombresDeTipos = () => cacheTipos.obtener();

/** Nombre de archivo seguro: sin rutas ni caracteres raros, máximo 200 y siempre .pdf. */
function limpiarNombre(valor, tipo) {
  let n = String(valor || '').split(/[\\/]/).pop().replace(/[\u0000-\u001f"<>|?*:]/g, '').trim().slice(0, 200);
  if (!n) n = `${TIPOS[tipo] || 'documento'}.pdf`;
  if (!/\.pdf$/i.test(n)) n = `${n}.pdf`;
  return n;
}

async function exigirRegistro(cfg, id) {
  if (!(await cfg.modelo.findById(id))) throw new NotFoundError(`No existe el ${cfg.etiqueta}`);
}

/** Documentos vigentes de un registro. */
async function listar(dueno, id) {
  const cfg = configDe(dueno);
  await exigirRegistro(cfg, id);
  const [docs, tipos] = await Promise.all([Documento.findAll({ [cfg.campo]: id, estado: 'ACTIVO' }), nombresDeTipos()]);
  return docs.map((d) => publico(d, tipos.get(d.id_tipo_documento)));
}

/** Documentos vigentes de TODOS los registros de un dueño, agrupados: Map(id del registro -> [documentos]). Una sola consulta. */
async function mapaPorDueno(dueno) {
  const cfg = configDe(dueno);
  const [docs, tipos] = await Promise.all([Documento.findAll({ estado: 'ACTIVO' }), nombresDeTipos()]);
  const porRegistro = new Map();
  for (const d of docs) {
    const duenoId = d[cfg.campo];
    if (duenoId === null || duenoId === undefined) continue;
    const lista = porRegistro.get(String(duenoId)) || [];
    lista.push(publico(d, tipos.get(d.id_tipo_documento)));
    porRegistro.set(String(duenoId), lista);
  }
  return porRegistro;
}

/** A cada fila de un listado le agrega `documentos: [{ id_documento, tipo, nombre_archivo }]` (ver mapaPorDueno). */
async function adjuntarA(dueno, filas) {
  const cfg = configDe(dueno);
  const porRegistro = await mapaPorDueno(dueno);
  const idCampo = cfg.modelo.idCampo;
  return filas.map((f) => ({ ...f, documentos: porRegistro.get(String(f[idCampo])) || [] }));
}

/** Guarda un documento nuevo. Si ya había uno vigente del mismo tipo, queda como REEMPLAZADO. */
async function subir({ dueno, id, tipo, nombre, contenido, actor }) {
  const cfg = configDe(dueno);
  if (!cfg.tipos.includes(tipo)) {
    throw invalido('tipo', `Un ${cfg.etiqueta} solo lleva: ${cfg.tipos.map((c) => TIPOS[c]).join(', ')}`);
  }
  if (!Buffer.isBuffer(contenido) || contenido.length === 0) {
    throw invalido('archivo', 'El archivo está vacío: envía un PDF (Content-Type: application/pdf)');
  }
  if (contenido.length > MAX_BYTES) throw invalido('archivo', 'El archivo no puede superar 5 MB');
  if (contenido.subarray(0, 5).toString('latin1') !== '%PDF-') throw invalido('archivo', 'Solo se aceptan archivos PDF');
  // Comprobar que el registro existe y buscar el tipo no dependen uno del otro: se hacen a la vez.
  const [, idTipo] = await Promise.all([exigirRegistro(cfg, id), resolverTipo(tipo)]);
  const archivo = limpiarNombre(nombre, tipo);

  return transaccion(async () => {
    // Si ya había uno vigente del mismo tipo, pasa a REEMPLAZADO (una sola consulta, sin leerlo antes).
    await Documento.updateWhere({ [cfg.campo]: id, id_tipo_documento: idTipo, estado: 'ACTIVO' }, { estado: 'REEMPLAZADO' });
    const doc = await Documento.create({
      id_tipo_documento: idTipo,
      [cfg.campo]: id,
      id_usuario: actor ? actor.id_usuario : null,
      nombre_archivo: archivo,
      estado: 'ACTIVO',
    });
    await DocumentoArchivo.create({ id_documento: doc.id_documento, contenido, tamano: contenido.length, mime: 'application/pdf' });
    return publico(doc, TIPOS[tipo]);
  });
}

// Documentos que se pueden traer de una compra o venta anterior de la MISMA contraparte (proveedor / cliente), para no volver a cargarlos.
const CONTRAPARTE = {
  compra: { campo: 'id_proveedor', modelo: Compra, etiqueta: 'proveedor' },
  venta: { campo: 'id_cliente', modelo: Venta, etiqueta: 'cliente' },
};

function contraparteDe(dueno) {
  const cp = CONTRAPARTE[dueno];
  if (!cp) throw invalido('dueno', 'Solo las compras (por proveedor) y las ventas (por cliente) pueden traer documentos de un registro anterior');
  return cp;
}

/**
 * El último documento vigente de cada tipo que ya se cargó en compras del mismo proveedor (o ventas del mismo cliente).
 * Devuelve [{ id_documento, tipo, tipo_nombre, nombre_archivo, fecha_carga, id_registro }].
 */
async function reutilizables(dueno, idContraparte) {
  const cp = contraparteDe(dueno);
  const cfg = configDe(dueno);
  const registros = await cp.modelo.findAll({ [cp.campo]: idContraparte });
  const ids = new Set(registros.map((r) => r[cfg.modelo.idCampo]));
  if (!ids.size) return [];
  const [docs, tipos] = await Promise.all([Documento.findAll({ estado: 'ACTIVO' }), nombresDeTipos()]);
  const ultimo = new Map(); // tipo -> documento más reciente
  for (const d of docs) {
    const idRegistro = d[cfg.campo];
    if (idRegistro === null || idRegistro === undefined || !ids.has(idRegistro)) continue;
    const tipo = codigoDeNombre(tipos.get(d.id_tipo_documento));
    if (!cfg.tipos.includes(tipo)) continue;
    const previo = ultimo.get(tipo);
    if (!previo || d.id_documento > previo.id_documento) ultimo.set(tipo, d);
  }
  return [...ultimo.values()].map((d) => ({ ...publico(d, tipos.get(d.id_tipo_documento)), id_registro: d[cfg.campo] }));
}

/**
 * Trae un documento de una compra/venta anterior a otra del mismo proveedor/cliente: se guarda una copia
 * (cada documento pertenece a un solo registro). Con otro proveedor/cliente se rechaza.
 */
async function copiar({ desde, dueno, id, actor }) {
  const cp = contraparteDe(dueno);
  const cfg = configDe(dueno);
  const origen = await Documento.findById(desde);
  if (!origen || origen.estado !== 'ACTIVO') throw new NotFoundError('Documento no encontrado');
  const idRegistroOrigen = origen[cfg.campo];
  if (idRegistroOrigen === null || idRegistroOrigen === undefined) throw invalido('desde', `Ese documento no pertenece a una ${cfg.etiqueta}`);
  const [registroOrigen, registroDestino] = await Promise.all([cfg.modelo.findById(idRegistroOrigen), cfg.modelo.findById(id)]);
  if (!registroDestino) throw new NotFoundError(`No existe la ${cfg.etiqueta}`);
  if (!registroOrigen || registroOrigen[cp.campo] !== registroDestino[cp.campo]) {
    throw invalido('desde', `Solo se puede traer un documento del mismo ${cp.etiqueta}`);
  }
  const [archivo, tipos] = await Promise.all([DocumentoArchivo.findOne({ id_documento: origen.id_documento }), nombresDeTipos()]);
  if (!archivo) throw new NotFoundError('El archivo de este documento ya no está disponible');
  return subir({
    dueno,
    id,
    tipo: codigoDeNombre(tipos.get(origen.id_tipo_documento)),
    nombre: origen.nombre_archivo,
    contenido: Buffer.from(archivo.contenido),
    actor,
  });
}

/** Documento vigente con sus bytes, para verlo o descargarlo. */
async function obtenerArchivo(id) {
  const doc = await Documento.findById(id);
  if (!doc || doc.estado !== 'ACTIVO') throw new NotFoundError('Documento no encontrado');
  const arch = await DocumentoArchivo.findOne({ id_documento: doc.id_documento });
  if (!arch) throw new NotFoundError('El archivo de este documento ya no está disponible');
  return { documento: doc, contenido: Buffer.from(arch.contenido), duenoDe: duenoDe(doc) };
}

/** Quita un documento (queda como ELIMINADO y se libera el archivo). */
async function eliminar(id) {
  const doc = await Documento.findById(id);
  if (!doc || doc.estado !== 'ACTIVO') throw new NotFoundError('Documento no encontrado');
  const dueno = duenoDe(doc);
  await transaccion(async () => {
    await Documento.update(doc.id_documento, { estado: 'ELIMINADO' });
    await DocumentoArchivo.removeWhere({ id_documento: doc.id_documento });
  });
  return dueno;
}

/** Datos del documento sin el archivo (para decidir permisos antes de eliminar). */
async function duenoDelDocumento(id) {
  const doc = await Documento.findById(id);
  if (!doc || doc.estado !== 'ACTIVO') throw new NotFoundError('Documento no encontrado');
  return duenoDe(doc);
}

/** Al eliminar un proveedor o cliente se van con él todos sus documentos (si falla la eliminación, se deshace todo). */
async function borrarDeDueno(dueno, id) {
  const cfg = configDe(dueno);
  const docs = await Documento.findAll({ [cfg.campo]: id });
  for (const d of docs) await DocumentoArchivo.removeWhere({ id_documento: d.id_documento });
  if (docs.length) await Documento.removeWhere({ [cfg.campo]: id });
}

module.exports = {
  TIPOS, DUENOS, MAX_BYTES, configDe, listar, adjuntarA, mapaPorDueno, subir, reutilizables, copiar, obtenerArchivo, eliminar, duenoDelDocumento, borrarDeDueno, limpiarNombre,
};
