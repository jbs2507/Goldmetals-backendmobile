const { Errores, texto, validarEstado } = require('./campos');

const TIPOS_INSUMO = ['ORO', 'POLIMETALICO'];
// El oro va solo en gramos; el material polimetálico (arenas), en gramos por tonelada.
const UNIDAD_POR_TIPO = { ORO: 'g', POLIMETALICO: 'g/t' };

function validarInsumo(body = {}) {
  const e = new Errores();

  const tipo = texto(body.tipo_insumo).toUpperCase();
  if (!TIPOS_INSUMO.includes(tipo)) e.agregar('tipo_insumo', 'El tipo de insumo debe ser ORO o POLIMETALICO');

  const nombre = texto(body.nombre);
  if (nombre.length < 3) e.agregar('nombre', 'El nombre debe tener al menos 3 caracteres');
  else if (nombre.length > 120) e.agregar('nombre', 'El nombre no puede superar 120 caracteres');

  // La unidad sale del tipo. Si la envían, tiene que coincidir.
  const unidad = UNIDAD_POR_TIPO[tipo];
  const enviada = texto(body.unidad_medida);
  if (unidad && enviada && enviada !== unidad) {
    e.agregar('unidad_medida', `La unidad de un insumo ${tipo} es "${unidad}"`);
  }

  const estado = body.estado === undefined || body.estado === null ? 'ACTIVO' : body.estado;
  validarEstado(e, estado);

  e.lanzar();
  return { tipo_insumo: tipo, nombre, unidad_medida: unidad, estado };
}

module.exports = { validarInsumo, TIPOS_INSUMO, UNIDAD_POR_TIPO };
