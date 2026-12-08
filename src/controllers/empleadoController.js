const crearControlador = require('./crudController');
const empleadoService = require('../services/empleadoService');
const { parseId } = require('../validators/campos');

// CRUD estándar + las acciones propias del módulo Empleados (acceso al sistema).
module.exports = {
  ...crearControlador(empleadoService, { archivoCsv: 'empleados' }),

  // Reenvía el código de confirmación de correo a un empleado con acceso que todavía no lo confirmó.
  reenviarCodigo: async (req, res) => res.json(await empleadoService.reenviarCodigo(parseId(req.params.id), req.usuario)),

  // Le da acceso al sistema a un empleado que ya existe: crea su usuario y le envía el código de confirmación de correo.
  darAcceso: async (req, res) => res.json(await empleadoService.darAcceso(parseId(req.params.id), req.body || {}, req.usuario)),

  // Convierte a un cliente (persona natural) en empleado con acceso: crea el empleado y su usuario con los datos del cliente.
  crearDesdeCliente: async (req, res) =>
    res.status(201).json(await empleadoService.crearDesdeCliente(parseId(req.params.idCliente), req.body || {}, req.usuario)),

  // Le quita el acceso al sistema: elimina su usuario y el empleado pasa a la lista de empleados normales.
  quitarAcceso: async (req, res) => res.json(await empleadoService.quitarAcceso(parseId(req.params.id), req.usuario)),
};
