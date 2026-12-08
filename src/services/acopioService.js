const Mina = require('../models/Mina');
const Acopio = require('../models/Acopio');
const crearServicio = require('./crudService');
const { cacheAcopios } = require('./catalogosCache');
const { validarAcopio } = require('../validators/origenValidator');
const { ci, ne } = require('../models/criterios');
const { DuplicadoError, ValidationError } = require('../errors');

/**
 * Módulo Minas y acopios — parte de los acopios (cada uno pertenece a una mina). Lo que se cree o edite aquí se ve de
 * inmediato en los formularios de Compras, Pedidos, Ventas e Insumos (solo salen los ACTIVOS de minas ACTIVAS).
 */

/** El modelo de acopios, pero cada fila trae el nombre de su mina (para buscar, mostrar y exportar). */
const nombresDeMinas = async () => new Map((await Mina.findAll()).map((m) => [m.id_mina, m]));
const conMina = (fila, minas) => {
  const mina = minas.get(fila.id_mina);
  return { ...fila, mina: mina ? mina.nombre : '', estado_mina: mina ? mina.estado : null };
};
const modeloConMina = {
  async findAll(...args) {
    const [filas, minas] = await Promise.all([Acopio.findAll(...args), nombresDeMinas()]);
    return filas.map((f) => conMina(f, minas));
  },
  async findById(id) {
    const fila = await Acopio.findById(id);
    return fila ? conMina(fila, await nombresDeMinas()) : fila;
  },
  findOne: (...args) => Acopio.findOne(...args),
  create: (...args) => Acopio.create(...args),
  update: (...args) => Acopio.update(...args),
  remove: (...args) => Acopio.remove(...args),
};

const base = crearServicio({
  modelo: modeloConMina,
  idCampo: 'id_acopio',
  entidad: 'Acopio',
  validar: validarAcopio,
  busqueda: ['nombre', 'direccion', 'mina'],
  filtros: ['id_mina'],
  csv: [
    { campo: 'id_acopio', titulo: 'ID' },
    { campo: 'nombre', titulo: 'Acopio' },
    { campo: 'mina', titulo: 'Mina' },
    { campo: 'direccion', titulo: 'Dirección' },
    { campo: 'estado', titulo: 'Estado' },
  ],
  async aFila(d) {
    if (!(await Mina.findById(d.id_mina))) {
      throw new ValidationError('Hay datos inválidos', [{ campo: 'id_mina', mensaje: 'La mina no existe' }]);
    }
    return { id_mina: d.id_mina, nombre: d.nombre, direccion: d.direccion, estado: d.estado };
  },
  async duplicado(fila, idExcluido) {
    const filtro = { id_mina: fila.id_mina, nombre: ci(fila.nombre) };
    if (idExcluido !== null) filtro.id_acopio = ne(idExcluido);
    if (await Acopio.findOne(filtro)) throw new DuplicadoError('Esa mina ya tiene un acopio con ese nombre');
  },
});

/** Las funciones que escriben limpian la lista guardada en memoria para que los formularios vean el cambio al instante. */
const conLimpieza = (fn) => async (...args) => {
  const r = await fn(...args);
  cacheAcopios.limpiar();
  return r;
};

module.exports = {
  listar: base.listar,
  resumen: base.resumen,
  exportarCsv: base.exportarCsv,
  obtener: base.obtener,
  crear: conLimpieza(base.crear),
  actualizar: conLimpieza(base.actualizar),
  cambiarEstado: conLimpieza(base.cambiarEstado),
  eliminar: conLimpieza(base.eliminar),
};
