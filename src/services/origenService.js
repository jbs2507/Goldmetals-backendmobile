const Mina = require('../models/Mina');
const Acopio = require('../models/Acopio');
const { cacheAcopios } = require('./catalogosCache');
const { ci } = require('../models/criterios');
const { DuplicadoError, NotFoundError, ValidationError } = require('../errors');
const { texto } = require('../validators/campos');

/** Minas y acopios (cada acopio pertenece a una mina). Desde el formulario de insumos se pueden agregar nuevos. */

const invalido = (campo, mensaje) => new ValidationError('Hay datos inválidos', [{ campo, mensaje }]);

function nombreValido(valor, max) {
  const nombre = texto(valor).replace(/\s+/g, ' ');
  if (nombre.length < 3) throw invalido('nombre', 'El nombre debe tener al menos 3 caracteres');
  if (nombre.length > max) throw invalido('nombre', `El nombre no puede superar ${max} caracteres`);
  return nombre;
}

const aMina = (m, acopios) => ({
  id_mina: m.id_mina,
  nombre: m.nombre,
  departamento: m.departamento || null,
  municipio: m.municipio || null,
  estado: m.estado,
  acopios: acopios.filter((a) => a.id_mina === m.id_mina).map((a) => ({ id_acopio: a.id_acopio, nombre: a.nombre, estado: a.estado })),
});

/** Todas las minas con sus acopios. */
async function listarMinas() {
  const [minas, acopios] = await Promise.all([Mina.findAll(), Acopio.findAll()]);
  return minas.map((m) => aMina(m, acopios));
}

async function crearMina(body = {}) {
  const nombre = nombreValido(body.nombre, 150);
  if (await Mina.findOne({ nombre: ci(nombre) })) throw new DuplicadoError('Ya existe una mina con ese nombre');
  const departamento = texto(body.departamento).replace(/\s+/g, ' ');
  if (departamento.length > 80) throw invalido('departamento', 'El departamento no puede superar 80 caracteres');
  const mina = await Mina.create({ nombre, departamento: departamento || null, estado: 'ACTIVO' });
  return aMina(mina, []);
}

async function crearAcopio(body = {}) {
  const nombre = nombreValido(body.nombre, 120);
  const id_mina = Number(body.id_mina);
  if (!Number.isInteger(id_mina) || id_mina <= 0) throw invalido('id_mina', 'Selecciona la mina del acopio');
  if (!(await Mina.findById(id_mina))) throw new NotFoundError('La mina no existe');
  if (await Acopio.findOne({ id_mina, nombre: ci(nombre) })) throw new DuplicadoError('Esa mina ya tiene un acopio con ese nombre');
  const acopio = await Acopio.create({ id_mina, nombre, estado: 'ACTIVO' });
  cacheAcopios.limpiar(); // el formulario de compras debe verlo de inmediato
  return { id_acopio: acopio.id_acopio, id_mina, nombre: acopio.nombre, estado: acopio.estado };
}

module.exports = { listarMinas, crearMina, crearAcopio };
