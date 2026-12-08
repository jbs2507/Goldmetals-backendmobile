const Insumo = require('../models/Insumo');
const crearServicio = require('./crudService');
const { validarInsumo } = require('../validators/insumoValidator');
const { ci, ne } = require('../models/criterios');
const { DuplicadoError } = require('../errors');

module.exports = crearServicio({
  modelo: Insumo,
  idCampo: 'id_insumo',
  entidad: 'Insumo',
  validar: validarInsumo,
  busqueda: ['nombre', 'tipo_insumo', 'unidad_medida'],
  filtros: ['tipo_insumo'],
  resumenPor: ['tipo_insumo'],
  csv: [
    { campo: 'id_insumo', titulo: 'ID' },
    { campo: 'tipo_insumo', titulo: 'Tipo de insumo' },
    { campo: 'nombre', titulo: 'Nombre' },
    { campo: 'unidad_medida', titulo: 'Unidad de medida' },
    { campo: 'estado', titulo: 'Estado' },
  ],
  // La unidad guardada no se arrastra al editar: siempre se recalcula según el tipo.
  alFusionar: (body) => ({ unidad_medida: undefined, ...body }),
  async aFila(d) {
    return { tipo_insumo: d.tipo_insumo, nombre: d.nombre, unidad_medida: d.unidad_medida, estado: d.estado };
  },
  async duplicado(fila, idExcluido) {
    const filtro = { tipo_insumo: fila.tipo_insumo, nombre: ci(fila.nombre) };
    if (idExcluido !== null) filtro.id_insumo = ne(idExcluido);
    if (await Insumo.findOne(filtro)) throw new DuplicadoError('Ya existe un insumo de ese tipo con ese nombre');
  },
});
