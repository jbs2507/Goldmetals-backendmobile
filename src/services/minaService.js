const Mina = require('../models/Mina');
const Acopio = require('../models/Acopio');
const crearServicio = require('./crudService');
const { cacheAcopios } = require('./catalogosCache');
const { validarMina, validarAcopiosNuevos } = require('../validators/origenValidator');
const { acopioEnUso, minaEnUso } = require('./origenUso');
const { ci, ne } = require('../models/criterios');
const { DuplicadoError, ConflictoError } = require('../errors');

/**
 * Módulo Minas y acopios — parte de las minas. Las minas y sus acopios son los que se eligen en Compras, Pedidos, Ventas e Insumos:
 * lo que aquí se crea, edita, activa o inactiva se refleja en esos formularios (solo salen los ACTIVOS).
 */
const base = crearServicio({
  modelo: Mina,
  idCampo: 'id_mina',
  entidad: 'Mina',
  validar: validarMina,
  busqueda: ['nombre', 'departamento', 'municipio'],
  csv: [
    { campo: 'id_mina', titulo: 'ID' },
    { campo: 'nombre', titulo: 'Mina' },
    { campo: 'departamento', titulo: 'Departamento' },
    { campo: 'municipio', titulo: 'Municipio' },
    { campo: 'cantidad_acopios', titulo: 'Acopios' },
    { campo: 'estado', titulo: 'Estado' },
  ],
  aFila: (d) => ({ nombre: d.nombre, departamento: d.departamento, municipio: d.municipio, estado: d.estado }),
  async duplicado(fila, idExcluido) {
    const filtro = { nombre: ci(fila.nombre) };
    if (idExcluido !== null) filtro.id_mina = ne(idExcluido);
    if (await Mina.findOne(filtro)) throw new DuplicadoError('Ya existe una mina con ese nombre');
  },
});

const resumirAcopios = (acopios) =>
  acopios.map((a) => ({ id_acopio: a.id_acopio, nombre: a.nombre, estado: a.estado }));

/** Agrega a cada mina sus acopios (todos, también los inactivos) y cuántos son. */
async function conAcopios(minas) {
  const acopios = await Acopio.findAll();
  return minas.map((m) => {
    const suyos = acopios.filter((a) => a.id_mina === m.id_mina);
    return { ...m, cantidad_acopios: suyos.length, acopios: resumirAcopios(suyos) };
  });
}

const listar = async (query) => conAcopios(await base.listar(query));
const obtener = async (id) => (await conAcopios([await base.obtener(id)]))[0];
const exportarCsv = async (query) => base.exportarCsv(query);

async function resumen() {
  const [r, acopios] = await Promise.all([base.resumen(), Acopio.findAll()]);
  return { ...r, total_acopios: acopios.length, acopios_activos: acopios.filter((a) => a.estado === 'ACTIVO').length };
}

// Después de cualquier cambio se limpia la lista de acopios guardada en memoria para que los formularios la vean de inmediato.
/** Registra la mina y, si vienen, sus acopios (todo se valida antes de guardar nada). */
async function crear(body = {}) {
  const nuevos = validarAcopiosNuevos(body.acopios);
  const mina = await base.crear(body);
  for (const a of nuevos) {
    await Acopio.create({ id_mina: mina.id_mina, nombre: a.nombre, direccion: a.direccion, estado: 'ACTIVO' });
  }
  cacheAcopios.limpiar();
  return (await conAcopios([mina]))[0];
}

async function actualizar(id, body) {
  const mina = await base.actualizar(id, body);
  cacheAcopios.limpiar();
  return (await conAcopios([mina]))[0];
}

async function cambiarEstado(id, estado) {
  const r = await base.cambiarEstado(id, estado);
  cacheAcopios.limpiar();
  return r;
}

/**
 * Elimina la mina junto con sus acopios, siempre que nada de eso se haya usado (compras, pedidos, ventas, producción o inventario).
 * Si ya se usó, no se borra nada y se explica que hay que inactivarla.
 */
async function eliminar(id) {
  await base.obtener(id); // 404 si no existe
  const suyos = await Acopio.findAll({ id_mina: id });
  if (await minaEnUso(id)) {
    throw new ConflictoError('No se puede eliminar: la mina ya tiene compras, producción o inventario asociados. Inactívala en su lugar.');
  }
  for (const a of suyos) {
    if (await acopioEnUso(a.id_acopio)) {
      throw new ConflictoError(
        `No se puede eliminar: el acopio «${a.nombre}» ya tiene compras, pedidos, ventas o inventario asociados. Inactiva la mina en su lugar.`,
      );
    }
  }
  for (const a of suyos) await Acopio.remove(a.id_acopio);
  await base.eliminar(id);
  cacheAcopios.limpiar();
}

module.exports = { listar, resumen, exportarCsv, obtener, crear, actualizar, cambiarEstado, eliminar };
