const servicio = require('../services/documentoService');
const { ValidationError, ForbiddenError } = require('../errors');
const { parseId } = require('../validators/campos');

const invalido = (campo, mensaje) => new ValidationError('Hay datos inválidos', [{ campo, mensaje }]);

/** El permiso depende de a quién pertenece el documento: proveedores.ver, clientes.editar... */
function exigir(req, modulo, ...acciones) {
  const permisos = req.usuario.permisos;
  if (!acciones.some((a) => permisos.includes(`${modulo}.${a}`))) {
    throw new ForbiddenError(`No tienes permiso para ${acciones[0]} documentos de ${modulo}`);
  }
}

/** De la URL (?proveedor=5 o ?cliente=3): a qué registro se refiere. Debe venir exactamente uno. */
function duenoDeQuery(query) {
  const dados = Object.keys(servicio.DUENOS).filter((k) => query[k] !== undefined);
  if (dados.length !== 1) throw invalido('dueno', 'Indica a qué registro pertenece: ?proveedor=ID, ?cliente=ID, ?compra=ID, ?venta=ID, ?pedido=ID o ?abono=ID');
  return { dueno: dados[0], id: parseId(query[dados[0]]) };
}

module.exports = {
  async listar(req, res) {
    const { dueno, id } = duenoDeQuery(req.query);
    exigir(req, servicio.configDe(dueno).modulo, 'ver');
    res.json(await servicio.listar(dueno, id));
  },

  // El cuerpo es el PDF tal cual (Content-Type: application/pdf); lo demás viaja en la URL:
  // POST /documentos?proveedor=5&tipo=RUT&nombre=rut.pdf
  async subir(req, res) {
    const { dueno, id } = duenoDeQuery(req.query);
    exigir(req, servicio.configDe(dueno).modulo, 'crear', 'editar');
    const creado = await servicio.subir({
      dueno,
      id,
      tipo: String(req.query.tipo || '').toUpperCase(),
      nombre: req.query.nombre,
      contenido: Buffer.isBuffer(req.body) ? req.body : null,
      actor: req.usuario,
    });
    res.status(201).json(creado);
  },

  // GET /documentos/reutilizables?dueno=compra&contraparte=ID_PROVEEDOR  (o dueno=venta con el ID del cliente)
  async reutilizables(req, res) {
    const dueno = String(req.query.dueno || '');
    exigir(req, servicio.configDe(dueno).modulo, 'ver');
    res.json(await servicio.reutilizables(dueno, parseId(req.query.contraparte)));
  },

  // POST /documentos/copiar  { desde, dueno, id }: trae un documento de un registro anterior del mismo proveedor/cliente.
  async copiar(req, res) {
    const { desde, dueno, id } = req.body || {};
    exigir(req, servicio.configDe(String(dueno || '')).modulo, 'crear', 'editar');
    res.status(201).json(await servicio.copiar({ desde: parseId(desde), dueno: String(dueno), id: parseId(id), actor: req.usuario }));
  },

  // Ver: exige "ver". Con ?descargar=1 exige además "descargar".
  async archivo(req, res) {
    const { documento, contenido, duenoDe } = await servicio.obtenerArchivo(parseId(req.params.id));
    exigir(req, duenoDe.cfg.modulo, 'ver');
    if (req.query.descargar) exigir(req, duenoDe.cfg.modulo, 'descargar');
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Length': contenido.length,
      'Content-Disposition': `${req.query.descargar ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(documento.nombre_archivo || 'documento.pdf')}`,
      'Cache-Control': 'private, no-store',
    });
    res.send(contenido);
  },

  async eliminar(req, res) {
    const id = parseId(req.params.id);
    const dueno = await servicio.duenoDelDocumento(id);
    exigir(req, dueno.cfg.modulo, 'editar');
    await servicio.eliminar(id);
    res.status(204).end();
  },
};
