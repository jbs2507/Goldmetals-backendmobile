const rolService = require('../services/rolService');
const { validarRol, validarCambioEstado } = require('../validators/rolValidator');
const { parseId } = require('../validators/campos');
const seguridad = require('../services/seguridadService');

/** Deja constancia de un cambio en roles/permisos (quién lo hizo y sobre qué rol). */
const auditar = (req, tipo, id, extra = {}) => seguridad.registrar(tipo, { req, correo: req.usuario.correo, detalle: { id_rol: id, ...extra } });

const listar = async (req, res) => res.json(await rolService.listar());
const catalogo = async (req, res) => res.json(await rolService.catalogo());
const obtener = async (req, res) => res.json(await rolService.obtener(parseId(req.params.id)));
async function crear(req, res) {
  const creado = await rolService.crear(validarRol(req.body));
  auditar(req, 'ROL_CREADO', creado.id_rol);
  res.status(201).json(creado);
}
async function actualizar(req, res) {
  const id = parseId(req.params.id);
  const r = await rolService.actualizar(id, validarRol(req.body, { parcial: true }));
  auditar(req, 'ROL_MODIFICADO', id);
  res.json(r);
}
async function cambiarEstado(req, res) {
  const id = parseId(req.params.id);
  const estado = validarCambioEstado(req.body).estado;
  const r = await rolService.cambiarEstado(id, estado);
  auditar(req, 'ROL_ESTADO', id, { estado });
  res.json(r);
}

async function eliminar(req, res) {
  const id = parseId(req.params.id);
  await rolService.eliminar(id);
  auditar(req, 'ROL_ELIMINADO', id);
  res.status(204).end();
}

module.exports = { listar, catalogo, obtener, crear, actualizar, cambiarEstado, eliminar };
