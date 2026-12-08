const { ValidationError } = require('../errors');
const { parseId } = require('../validators/campos');
const { validarCambioEstado } = require('../validators/rolValidator');

const invalido = (campo, mensaje) => new ValidationError('Hay datos inválidos', [{ campo, mensaje }]);

/** El cuerpo tiene que ser un objeto JSON ({ ... }), no una lista ni un texto. */
function cuerpo(req) {
  const b = req.body;
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw invalido('body', 'Envía los datos en formato JSON');
  return b;
}

/** Controller estándar de un módulo de catálogo. Livianos: toda la lógica vive en el service. */
function crearControlador(servicio, { archivoCsv }) {
  return {
    listar: async (req, res) => res.json(await servicio.listar(req.query)),
    resumen: async (req, res) => res.json(await servicio.resumen()),
    obtener: async (req, res) => res.json(await servicio.obtener(parseId(req.params.id))),
    crear: async (req, res) => res.status(201).json(await servicio.crear(cuerpo(req), req.usuario)),

    async actualizar(req, res) {
      const id = parseId(req.params.id);
      const b = cuerpo(req);
      if (!Object.keys(b).length) throw invalido('body', 'No hay datos para actualizar');
      res.json(await servicio.actualizar(id, b, req.usuario));
    },

    async cambiarEstado(req, res) {
      const id = parseId(req.params.id);
      res.json(await servicio.cambiarEstado(id, validarCambioEstado(req.body || {}).estado, req.usuario));
    },

    async eliminar(req, res) {
      await servicio.eliminar(parseId(req.params.id), req.usuario);
      res.status(204).end();
    },

    async exportar(req, res) {
      const csv = await servicio.exportarCsv(req.query);
      const fecha = new Date().toISOString().slice(0, 10);
      res.set({
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${archivoCsv}_${fecha}.csv"`,
      });
      res.send(csv);
    },
  };
}

module.exports = crearControlador;
