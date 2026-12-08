const Cliente = require('../models/Cliente');
const crearServicio = require('./crudService');
const tipoService = require('./tipoIdentificacionService');
const { validarCliente } = require('../validators/clienteValidator');
const { ne } = require('../models/criterios');
const documentoService = require('./documentoService');
const contratoService = require('./contratoService');
const { transaccion } = require('../config/db');
const { DuplicadoError } = require('../errors');

const base = crearServicio({
  modelo: Cliente,
  idCampo: 'id_cliente',
  entidad: 'Cliente',
  usaTipos: true,
  validar: validarCliente,
  busqueda: ['nombre', 'numero_documento', 'tipo_documento', 'correo', 'telefono', 'pais', 'representante_nombre'],
  filtros: ['tipo_cliente', 'tipo_documento', 'pais'],
  resumenPor: ['tipo_cliente'],
  csv: [
    { campo: 'id_cliente', titulo: 'ID' },
    { campo: 'tipo_cliente', titulo: 'Tipo de cliente' },
    { campo: 'nombre', titulo: 'Nombre o razón social' },
    { campo: 'tipo_documento', titulo: 'Tipo de documento' },
    { campo: 'numero_documento', titulo: 'Número de documento' },
    { campo: 'representante_nombre', titulo: 'Representante' },
    { campo: 'representante_correo', titulo: 'Correo del representante' },
    { campo: 'pais', titulo: 'País' },
    { campo: 'telefono', titulo: 'Teléfono' },
    { campo: 'correo', titulo: 'Correo' },
    { campo: 'estado', titulo: 'Estado' },
  ],
  async aFila(d) {
    const tipo = await tipoService.resolverCodigo(d.tipo_documento);
    return {
      tipo_cliente: d.tipo_cliente,
      nombre: d.nombre,
      id_tipo_identificacion: tipo.id_tipo_identificacion,
      numero_documento: d.numero_documento,
      representante_nombre: d.representante_nombre,
      representante_correo: d.representante_correo,
      representante_documento: d.representante_documento,
      ciudad: d.ciudad,
      direccion: d.direccion,
      pais: d.pais,
      telefono: d.telefono,
      correo: d.correo,
      estado: d.estado,
    };
  },
  async duplicado(fila, idExcluido) {
    const filtro = { id_tipo_identificacion: fila.id_tipo_identificacion, numero_documento: fila.numero_documento };
    if (idExcluido !== null) filtro.id_cliente = ne(idExcluido);
    if (await Cliente.findOne(filtro)) throw new DuplicadoError('Ya existe un cliente con ese tipo y número de documento');
  },
});

// Cada cliente trae sus documentos vigentes (documentos: [{ id_documento, tipo, nombre_archivo }]); al eliminarlo se van con él.
const conDocumentos = async (fila) => (await documentoService.adjuntarA('cliente', [fila]))[0];

module.exports = {
  ...base,
  listar: async (query) => documentoService.adjuntarA('cliente', await base.listar(query)),
  obtener: async (id) => conDocumentos(await base.obtener(id)),
  crear: async (body) => ({ ...(await base.crear(body)), documentos: [] }),
  actualizar: async (id, body) => conDocumentos(await base.actualizar(id, body)),
  eliminar: (id) =>
    transaccion(async () => {
      await contratoService.borrarDeCliente(id); // antes que los documentos: el contrato firmado apunta a su PDF
      await documentoService.borrarDeDueno('cliente', id);
      await base.eliminar(id);
    }),
};
