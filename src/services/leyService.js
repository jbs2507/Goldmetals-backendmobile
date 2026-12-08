const Ley = require('../models/Ley');
const DetalleCompra = require('../models/DetalleCompra');
const crearServicio = require('./crudService');
const { validarLey } = require('../validators/leyValidator');
const { ci, ne } = require('../models/criterios');
const { DuplicadoError, ConflictoError } = require('../errors');
const precioOroService = require('./precioOroService');

/**
 * Módulo Leyes: las leyes del oro (24k, 22k, 18k...) con su precio unitario (por gramo, en COP).
 * El formulario de Compras las ofrece en el detalle de la compra: al elegir una ley, el precio unitario sale solo.
 * Una ley inactiva deja de salir en el formulario; una ley que ya se usó en una compra no se elimina (se inactiva).
 */
const aNumero = (v) => (v === null || v === undefined ? null : Number(v));
const aPublica = (l) => ({ id_ley: l.id_ley, nombre: l.nombre, precio_unitario: aNumero(l.precio_unitario), estado: l.estado });

const base = crearServicio({
  modelo: Ley,
  idCampo: 'id_ley',
  entidad: 'Ley',
  validar: validarLey,
  busqueda: ['nombre'],
  csv: [
    { campo: 'id_ley', titulo: 'ID' },
    { campo: 'nombre', titulo: 'Ley' },
    { campo: 'precio_unitario', titulo: 'Precio unitario (COP)' },
    { campo: 'estado', titulo: 'Estado' },
  ],
  aFila: (d) => ({ nombre: d.nombre, precio_unitario: d.precio_unitario, estado: d.estado }),
  async duplicado(fila, idExcluido) {
    const filtro = { nombre: ci(fila.nombre) };
    if (idExcluido !== null) filtro.id_ley = ne(idExcluido);
    if (await Ley.findOne(filtro)) throw new DuplicadoError('Ya existe una ley con ese nombre');
  },
});

const listar = async (query) => (await base.listar(query)).map(aPublica);
const obtener = async (id) => aPublica(await base.obtener(id));
const crear = async (body) => aPublica(await base.crear(body));
const actualizar = async (id, body) => aPublica(await base.actualizar(id, body));
const { resumen, exportarCsv, cambiarEstado } = base;

/** Una ley que ya está en una compra no se puede eliminar: se inactiva. */
async function eliminar(id) {
  await base.obtener(id); // 404 si no existe
  if (await DetalleCompra.findOne({ id_ley: id })) {
    throw new ConflictoError('No se puede eliminar: la ley ya se usó en compras. Inactívala en su lugar.');
  }
  await base.eliminar(id);
}

/** Todas las leyes (con su estado) para el selector del formulario de compras. */
const catalogo = async () => (await Ley.findAll()).map(aPublica);

/**
 * Precio del mercado (oro en vivo × TRM) y lo que le corresponde a cada ley según sus quilates.
 * Las leyes cuyo nombre no dice los quilates (ej. "Oro de río") no se calculan: quedan con su precio.
 */
async function referencia() {
  const mercado = await precioOroService.obtener();
  const leyes = (await Ley.findAll()).map(aPublica).map((l) => {
    const quilates = precioOroService.quilatesDe(l.nombre);
    return { ...l, quilates, precio_mercado: quilates ? precioOroService.precioPorQuilates(mercado.precio_24k_gramo, quilates) : null };
  });
  return { ...mercado, leyes };
}

/** Pone en cada ley con quilates el precio del mercado de hoy. Devuelve las actualizadas y las que no se pudieron calcular. */
async function actualizarPreciosMercado() {
  const ref = await referencia();
  const actualizadas = [];
  const omitidas = [];
  for (const l of ref.leyes) {
    if (l.precio_mercado === null) {
      omitidas.push(l.nombre);
      continue;
    }
    if (aNumero(l.precio_unitario) !== l.precio_mercado) await Ley.update(l.id_ley, { precio_unitario: l.precio_mercado });
    actualizadas.push({ id_ley: l.id_ley, nombre: l.nombre, precio_unitario: l.precio_mercado });
  }
  return { actualizadas, omitidas, mercado: { precio_24k_gramo: ref.precio_24k_gramo, oro_usd_onza: ref.oro_usd_onza, trm: ref.trm, actualizado: ref.actualizado, consultado: ref.consultado, fuente: ref.fuente } };
}

module.exports = { referencia, actualizarPreciosMercado, listar, resumen, exportarCsv, obtener, crear, actualizar, cambiarEstado, eliminar, catalogo };
