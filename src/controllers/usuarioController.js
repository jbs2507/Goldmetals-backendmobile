const usuarioService = require('../services/usuarioService');
const { validarCrear, validarActualizar } = require('../validators/usuarioValidator');
const { parseId } = require('../validators/campos');
const seguridad = require('../services/seguridadService');

const listar = async (req, res) => res.json(await usuarioService.listar());
const obtener = async (req, res) => res.json(await usuarioService.obtener(parseId(req.params.id)));

async function crear(req, res) {
  const creado = await usuarioService.crear(validarCrear(req.body));
  seguridad.registrar('USUARIO_CREADO', { req, correo: req.usuario.correo, detalle: { id_usuario: creado.id_usuario, correo: creado.correo, rol: creado.rol } });
  res.status(201).json(creado);
}

async function actualizar(req, res) {
  const id = parseId(req.params.id);
  const cambios = validarActualizar(req.body);
  const r = await usuarioService.actualizar(id, cambios, { sincronizarEmpleado: true });
  // Solo se deja constancia de lo delicado: rol, estado y correo (no de cada cambio de nombre o teléfono).
  const delicado = ['id_rol', 'rol', 'estado', 'correo'].filter((k) => cambios[k] !== undefined);
  if (delicado.length) seguridad.registrar('USUARIO_MODIFICADO', { req, correo: req.usuario.correo, detalle: { id_usuario: id, campos: delicado } });
  res.json(r);
}

async function eliminar(req, res) {
  const id = parseId(req.params.id);
  await usuarioService.eliminar(id, req.usuario);
  seguridad.registrar('USUARIO_ELIMINADO', { req, correo: req.usuario.correo, detalle: { id_usuario: id } });
  res.status(204).end();
}

module.exports = { listar, obtener, crear, actualizar, eliminar };
