const Cliente = require('../models/Cliente');
const ContratoCliente = require('../models/ContratoCliente');
const Usuario = require('../models/Usuario');
const tipoService = require('./tipoIdentificacionService');
const documentoService = require('./documentoService');
const empresa = require('../config/empresa');
const { construirContrato, aliasSugerido, membrete, VERSION } = require('./contratos/plantillaColaboracion');
const { aDocx } = require('./contratos/renderDocx');
const { aPdf } = require('./contratos/renderPdf');
const { limpiarTexto } = require('./contratos/marcado');
const { hoyISO } = require('../utils/fechaUtils');
const { Errores, texto } = require('../validators/campos');
const { transaccion } = require('../config/db');
const { NotFoundError, ConflictoError } = require('../errors');

/**
 * Contrato de colaboración de cada cliente: el sistema lo arma con los datos del cliente (plantilla), se descarga en Word
 * o PDF, se lleva a la notaría y, cuando regresa firmado, se sube escaneado.
 *
 *   GENERADO -> EN_NOTARIA -> FIRMADO      (REEMPLAZADO: se generó uno nuevo antes de firmar)
 *
 * Cada contrato guarda una copia de los datos con los que se generó (datos): el archivo que se descarga siempre sale de esa
 * copia, así que no cambia aunque después cambien la ficha del cliente o los datos de la empresa.
 */
const ESTADOS = { GENERADO: 'GENERADO', EN_NOTARIA: 'EN_NOTARIA', FIRMADO: 'FIRMADO', REEMPLAZADO: 'REEMPLAZADO' };
const FORMATOS = {
  docx: { ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  pdf: { ext: 'pdf', mime: 'application/pdf' },
};
// Datos de la ficha que el contrato necesita y que el cliente puede no tener todavía.
const CAMPOS_DE_FICHA = ['ciudad', 'direccion', 'representante_documento'];

const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const fechaValida = (iso) => {
  if (!RE_FECHA.test(iso)) return false;
  const [a, m, d] = iso.split('-').map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
};

async function clienteConTipo(id) {
  const [fila, tipos] = await Promise.all([Cliente.findById(id), tipoService.mapaPorId()]);
  if (!fila) throw new NotFoundError('Cliente no encontrado');
  return tipoService.conTipo(fila, tipos);
}

async function contratoDe(idCliente, idContrato) {
  const contrato = await ContratoCliente.findById(idContrato);
  if (!contrato || String(contrato.id_cliente) !== String(idCliente)) throw new NotFoundError('Contrato no encontrado');
  return contrato;
}

/** Qué datos de la ficha faltan para poder generar el contrato. */
function faltantes(c) {
  const faltan = [];
  if (!texto(c.ciudad)) faltan.push('ciudad');
  if (!texto(c.direccion)) faltan.push('direccion');
  if (c.tipo_cliente === 'JURIDICA' && !texto(c.representante_documento)) faltan.push('representante_documento');
  return faltan;
}

const publico = (c, usuarios) => {
  const usuario = usuarios.get(c.id_usuario_genera);
  const historial = [{ estado: ESTADOS.GENERADO, fecha: c.fecha_generacion, usuario: usuario ? usuario.nombre_completo : null }];
  if (c.fecha_notaria) historial.push({ estado: ESTADOS.EN_NOTARIA, fecha: c.fecha_notaria });
  if (c.fecha_firma) historial.push({ estado: ESTADOS.FIRMADO, fecha: c.fecha_firma });
  return {
    id_contrato: c.id_contrato,
    id_cliente: c.id_cliente,
    estado: c.estado,
    fecha_contrato: c.fecha_contrato,
    plantilla_version: c.plantilla_version,
    alias: c.datos ? c.datos.alias : null,
    fecha_generacion: c.fecha_generacion,
    usuario_genera: usuario ? usuario.nombre_completo : null,
    fecha_notaria: c.fecha_notaria || null,
    fecha_firma: c.fecha_firma || null,
    id_documento: c.id_documento || null,
    historial,
  };
};

async function mapaDeUsuarios(contratos) {
  const ids = [...new Set(contratos.map((c) => c.id_usuario_genera).filter((x) => x !== null && x !== undefined))];
  const lista = await Promise.all(ids.map((id) => Usuario.findById(id)));
  return new Map(lista.filter(Boolean).map((u) => [u.id_usuario, u]));
}

/** Contratos del cliente (el más reciente primero), su estado actual y qué datos de la ficha faltan para generar uno. */
async function listar(idCliente) {
  const cliente = await clienteConTipo(idCliente);
  const todos = (await ContratoCliente.findAll({ id_cliente: idCliente })).sort((a, b) => b.id_contrato - a.id_contrato);
  const usuarios = await mapaDeUsuarios(todos);
  const vigente = todos.find((c) => c.estado !== ESTADOS.REEMPLAZADO) || null;
  return {
    estado: vigente ? vigente.estado : 'SIN_CONTRATO',
    vigente: vigente ? publico(vigente, usuarios) : null,
    faltan: faltantes(cliente),
    alias_sugerido: aliasSugerido(cliente.nombre, cliente.tipo_cliente),
    contratos: todos.map((c) => publico(c, usuarios)),
  };
}

/** Valida lo recibido junto con la ficha y arma los datos del contrato (sin tocar nada todavía). */
function prepararDatos(cliente, body) {
  const e = new Errores();
  const dato = (campo) => (body[campo] !== undefined && body[campo] !== null ? texto(String(body[campo])) : texto(cliente[campo]));

  const fecha = texto(body.fecha_contrato) || hoyISO();
  if (!fechaValida(fecha)) e.agregar('fecha_contrato', 'La fecha del contrato no es válida');

  const alias = limpiarTexto(body.alias || aliasSugerido(cliente.nombre, cliente.tipo_cliente)).toUpperCase();
  if (alias.length < 2 || alias.length > 40) e.agregar('alias', 'El nombre corto debe tener entre 2 y 40 caracteres');

  const ciudad = limpiarTexto(dato('ciudad'));
  if (!ciudad) e.agregar('ciudad', 'Escribe la ciudad de domicilio del cliente');
  else if (ciudad.length < 2 || ciudad.length > 80) e.agregar('ciudad', 'La ciudad debe tener entre 2 y 80 caracteres');

  const direccion = limpiarTexto(dato('direccion'));
  if (!direccion) e.agregar('direccion', 'Escribe la dirección del cliente');
  else if (direccion.length < 5 || direccion.length > 200) e.agregar('direccion', 'La dirección debe tener entre 5 y 200 caracteres');

  const juridica = cliente.tipo_cliente === 'JURIDICA';
  let representanteDocumento = null;
  if (juridica) {
    representanteDocumento = dato('representante_documento').replace(/[.\s]/g, '');
    if (!representanteDocumento) e.agregar('representante_documento', 'Escribe la cédula del representante legal');
    else if (!/^\d{5,15}$/.test(representanteDocumento)) e.agregar('representante_documento', 'La cédula debe tener solo números (entre 5 y 15 dígitos)');
    if (!texto(cliente.representante_nombre)) e.agregar('representante_nombre', 'Falta el nombre del representante legal en la ficha del cliente');
  }
  e.lanzar();

  return {
    cliente: {
      nombre: limpiarTexto(cliente.nombre),
      tipo_cliente: cliente.tipo_cliente,
      tipo_documento: cliente.tipo_documento,
      numero_documento: limpiarTexto(cliente.numero_documento),
      ciudad,
      direccion,
      telefono: limpiarTexto(cliente.telefono),
      correo: limpiarTexto(cliente.correo),
      representante_nombre: juridica ? limpiarTexto(cliente.representante_nombre) : null,
      representante_documento: representanteDocumento,
    },
    empresa: { ...empresa },
    alias,
    fecha,
  };
}

/**
 * Genera un contrato nuevo para el cliente. Los datos que falten en la ficha llegan en el cuerpo
 * (ciudad, direccion, representante_documento) y, salvo guardar_en_ficha:false, quedan guardados en la ficha.
 * Si ya había uno sin firmar, pasa a REEMPLAZADO. Si ya hay uno firmado, no se genera otro.
 */
async function generar(idCliente, body = {}, actor = null) {
  const cliente = await clienteConTipo(idCliente);
  const existentes = await ContratoCliente.findAll({ id_cliente: idCliente });
  if (existentes.some((c) => c.estado === ESTADOS.FIRMADO)) {
    throw new ConflictoError('Este cliente ya tiene un contrato firmado. No se puede generar otro.');
  }
  const datos = prepararDatos(cliente, body);

  const creado = await transaccion(async () => {
    for (const c of existentes.filter((x) => x.estado !== ESTADOS.REEMPLAZADO)) {
      await ContratoCliente.update(c.id_contrato, { estado: ESTADOS.REEMPLAZADO });
    }
    if (body.guardar_en_ficha !== false) {
      const cambios = {};
      for (const campo of CAMPOS_DE_FICHA) {
        const nuevo = datos.cliente[campo];
        if (nuevo && nuevo !== cliente[campo]) cambios[campo] = nuevo;
      }
      if (Object.keys(cambios).length) await Cliente.update(idCliente, cambios);
    }
    return ContratoCliente.create({
      id_cliente: idCliente,
      estado: ESTADOS.GENERADO,
      fecha_contrato: datos.fecha,
      plantilla_version: VERSION,
      datos,
      id_usuario_genera: actor ? actor.id_usuario : null,
      fecha_generacion: new Date().toISOString(),
    });
  });
  return publico(creado, await mapaDeUsuarios([creado]));
}

const quitarAcentos = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const nombreArchivo = (datos, ext) => {
  const slug = quitarAcentos(datos.cliente.nombre).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'cliente';
  return `Contrato_colaboracion_${slug}_${datos.fecha}.${ext}`;
};

/** El contrato como archivo (Word o PDF), armado con los datos con los que se generó. */
async function archivo(idCliente, idContrato, formato = 'docx') {
  const fmt = FORMATOS[String(formato).toLowerCase()];
  if (!fmt) throw new ConflictoError('El formato debe ser docx o pdf');
  const contrato = await contratoDe(idCliente, idContrato);
  const bloques = construirContrato(contrato.datos);
  const titulo = `Contrato de colaboración – ${contrato.datos.cliente.nombre}`;
  const opciones = { titulo, ...membrete(contrato.datos) };
  const buffer = fmt.ext === 'docx' ? await aDocx(bloques, opciones) : await aPdf(bloques, opciones);
  return { buffer, mime: fmt.mime, nombre: nombreArchivo(contrato.datos, fmt.ext) };
}

/** GENERADO -> EN_NOTARIA: queda anotado que el contrato ya se llevó a la notaría. */
async function marcarEnNotaria(idCliente, idContrato) {
  const contrato = await contratoDe(idCliente, idContrato);
  if (contrato.estado !== ESTADOS.GENERADO) {
    throw new ConflictoError(contrato.estado === ESTADOS.EN_NOTARIA ? 'El contrato ya estaba marcado como enviado a notaría' : 'Solo un contrato generado puede marcarse como enviado a notaría');
  }
  const actualizado = await ContratoCliente.update(idContrato, { estado: ESTADOS.EN_NOTARIA, fecha_notaria: new Date().toISOString() });
  return publico(actualizado, await mapaDeUsuarios([actualizado]));
}

/**
 * Sube el contrato firmado y escaneado (PDF): queda en los documentos del cliente como "Contrato" y el contrato pasa a FIRMADO.
 * Se puede subir directo desde GENERADO (si no se marcó el paso por notaría).
 */
async function registrarFirmado(idCliente, idContrato, { nombre, contenido, actor }) {
  const contrato = await contratoDe(idCliente, idContrato);
  if (contrato.estado === ESTADOS.FIRMADO) throw new ConflictoError('Este contrato ya está firmado');
  if (contrato.estado === ESTADOS.REEMPLAZADO) throw new ConflictoError('Este contrato fue reemplazado por uno más reciente');

  const actualizado = await transaccion(async () => {
    const doc = await documentoService.subir({ dueno: 'cliente', id: idCliente, tipo: 'CONTRATO', nombre, contenido, actor });
    return ContratoCliente.update(idContrato, { estado: ESTADOS.FIRMADO, fecha_firma: new Date().toISOString(), id_documento: doc.id_documento });
  });
  return publico(actualizado, await mapaDeUsuarios([actualizado]));
}

/** Al eliminar un cliente se van con él sus contratos (van antes que los documentos: apuntan al PDF firmado). */
const borrarDeCliente = (idCliente) => ContratoCliente.removeWhere({ id_cliente: idCliente });

module.exports = { ESTADOS, listar, generar, archivo, marcarEnNotaria, registrarFirmado, borrarDeCliente, faltantes };
