const { ValidationError, NotFoundError, ConflictoError } = require('../errors');
const { ESTADOS } = require('../validators/campos');
const { coincideBusqueda, soloTexto } = require('../utils/listaUtils');
const { aCsv } = require('../utils/csvUtils');
const tipoService = require('./tipoIdentificacionService');

/**
 * Arma el service de un módulo de catálogo (proveedores, clientes, empleados, insumos...) con el mismo comportamiento:
 * listar con búsqueda y filtros, tarjetas de resumen, exportar a CSV, consultar, crear, editar,
 * cambiar estado y eliminar.
 *
 * cfg:
 *  modelo, idCampo, entidad        el modelo, su columna id y el nombre para los mensajes ("Cliente")
 *  validar(body)                   valida un registro COMPLETO y devuelve los datos limpios (lanza 400)
 *  aFila(datos)                    de los datos validados a las columnas de la tabla
 *  duplicado(fila, idExcluido)     lanza DuplicadoError si ya existe (opcional)
 *  usaTipos                        true si la tabla tiene id_tipo_identificacion
 *  busqueda                        campos donde busca ?buscar=
 *  filtros                         campos que se pueden filtrar con ?campo=valor (además de ?estado=)
 *  resumenPor                      campos para contar por valor en el resumen
 *  csv                             columnas del archivo exportado
 *  alFusionar(body)                ajusta lo recibido antes de mezclarlo con lo guardado (opcional)
 *  alActivar                       campos extra al activar el registro (opcional)
 */
function crearServicio(cfg) {
  const { modelo, idCampo, entidad, validar, aFila, duplicado, usaTipos = false } = cfg;
  const busqueda = cfg.busqueda || [];
  const filtros = cfg.filtros || [];
  const resumenPor = cfg.resumenPor || [];

  const cargarTipos = () => (usaTipos ? tipoService.mapaPorId() : null);
  const publico = (fila, tipos) => (usaTipos ? tipoService.conTipo(fila, tipos) : fila);

  async function buscar(id) {
    const fila = await modelo.findById(id);
    if (!fila) throw new NotFoundError(`${entidad} no encontrado`);
    return fila;
  }

  async function filasFiltradas(query = {}) {
    const [tipos, todas] = await Promise.all([cargarTipos(), modelo.findAll()]);
    let filas = todas.map((f) => publico(f, tipos));

    const estado = soloTexto(query.estado).toUpperCase();
    if (estado) {
      if (!ESTADOS.includes(estado)) {
        throw new ValidationError('Hay datos inválidos', [{ campo: 'estado', mensaje: 'El estado debe ser ACTIVO o INACTIVO' }]);
      }
      filas = filas.filter((f) => f.estado === estado);
    }
    for (const campo of filtros) {
      const v = soloTexto(query[campo]).toUpperCase();
      if (v) filas = filas.filter((f) => String(f[campo] ?? '').toUpperCase() === v);
    }
    const q = soloTexto(query.buscar);
    if (q) filas = filas.filter((f) => coincideBusqueda(f, busqueda, q));
    return filas;
  }

  const listar = (query) => filasFiltradas(query);

  /** Las tarjetas de arriba de cada módulo: cuántos hay, cuántos activos, etc. */
  async function resumen() {
    const filas = await modelo.findAll();
    const r = {
      total: filas.length,
      activos: filas.filter((f) => f.estado === 'ACTIVO').length,
      inactivos: filas.filter((f) => f.estado === 'INACTIVO').length,
    };
    for (const campo of resumenPor) {
      r[`por_${campo}`] = filas.reduce((acc, f) => {
        const k = f[campo] ?? 'SIN_DATO';
        acc[k] = (acc[k] || 0) + 1;
        return acc;
      }, {});
    }
    return r;
  }

  async function exportarCsv(query) {
    return aCsv(cfg.csv, await filasFiltradas(query));
  }

  async function obtener(id) {
    // El registro y el catálogo de tipos se piden juntos (una sola vuelta a la base).
    const [fila, tipos] = await Promise.all([buscar(id), cargarTipos()]);
    return publico(fila, tipos);
  }

  /** Datos limpios -> columnas de la tabla, verificando que no se repita. */
  async function prepararFila(datos, idExcluido = null) {
    const fila = await aFila(datos);
    if (duplicado) await duplicado(fila, idExcluido);
    return fila;
  }

  async function crear(body) {
    const fila = await prepararFila(validar(body));
    const creado = await modelo.create(fila);
    return publico(creado, await cargarTipos());
  }

  /** Como crear, pero con columnas extra fijadas por el servidor (ej. id_usuario de un empleado con acceso). Nunca vienen del cliente. */
  async function crearConExtra(body, extra) {
    const fila = await prepararFila(validar(body));
    const creado = await modelo.create({ ...fila, ...extra });
    return publico(creado, await cargarTipos());
  }

  async function actualizar(id, body) {
    const [actual, tipos] = await Promise.all([buscar(id), cargarTipos()]);
    const cambios = cfg.alFusionar ? cfg.alFusionar(body, actual) : body;
    // Se mezcla lo guardado con lo nuevo y se valida el resultado completo (así las reglas entre campos siempre se cumplen).
    const fusion = { ...publico(actual, tipos), ...cambios };
    const fila = await prepararFila(validar(fusion), id);
    const actualizado = await modelo.update(id, fila);
    return publico(actualizado, tipos);
  }

  /** Activa o inactiva. Sin estado explícito, alterna (como la web). */
  async function cambiarEstado(id, estado) {
    const actual = await buscar(id);
    const nuevo = estado || (actual.estado === 'ACTIVO' ? 'INACTIVO' : 'ACTIVO');
    const extra = nuevo === 'ACTIVO' && cfg.alActivar ? cfg.alActivar : {};
    await modelo.update(id, { estado: nuevo, ...extra });
    return { [idCampo]: id, estado: nuevo };
  }

  async function eliminar(id) {
    await buscar(id);
    try {
      await modelo.remove(id);
    } catch (e) {
      if (e instanceof ConflictoError) {
        throw new ConflictoError(`No se puede eliminar: el ${entidad.toLowerCase()} ya tiene registros asociados (compras, pedidos, documentos...). Inactívalo en su lugar.`);
      }
      throw e;
    }
  }

  return { listar, resumen, exportarCsv, obtener, crear, crearConExtra, actualizar, cambiarEstado, eliminar };
}

module.exports = crearServicio;
