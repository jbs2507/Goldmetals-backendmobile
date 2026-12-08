const servicio = require('../services/contratoService');
const { ValidationError } = require('../errors');
const { parseId } = require('../validators/campos');

const invalido = (campo, mensaje) => new ValidationError('Hay datos inválidos', [{ campo, mensaje }]);

module.exports = {
  listar: async (req, res) => res.json(await servicio.listar(parseId(req.params.id))),

  async generar(req, res) {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    res.status(201).json(await servicio.generar(parseId(req.params.id), body, req.usuario));
  },

  // Descargar exige el permiso "descargar" (lo revisa la ruta). ?formato=docx (por defecto) o pdf.
  async archivo(req, res) {
    const { buffer, mime, nombre } = await servicio.archivo(parseId(req.params.id), parseId(req.params.idContrato), req.query.formato || 'docx');
    res.set({
      'Content-Type': mime,
      'Content-Length': buffer.length,
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(nombre)}`,
      'Cache-Control': 'private, no-store',
    });
    res.send(buffer);
  },

  marcarEnNotaria: async (req, res) => res.json(await servicio.marcarEnNotaria(parseId(req.params.id), parseId(req.params.idContrato))),

  // El cuerpo es el PDF escaneado tal cual (igual que /documentos): POST .../firmado?nombre=contrato_firmado.pdf
  async subirFirmado(req, res) {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw invalido('archivo', 'Envía el PDF del contrato firmado (Content-Type: application/pdf)');
    res.status(201).json(await servicio.registrarFirmado(parseId(req.params.id), parseId(req.params.idContrato), {
      nombre: req.query.nombre,
      contenido: req.body,
      actor: req.usuario,
    }));
  },
};
