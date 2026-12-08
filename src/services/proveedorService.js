const Proveedor = require('../models/Proveedor');
const crearServicio = require('./crudService');
const tipoService = require('./tipoIdentificacionService');
const { validarProveedor } = require('../validators/proveedorValidator');
const { ne } = require('../models/criterios');
const documentoService = require('./documentoService');
const { transaccion } = require('../config/db');
const { DuplicadoError } = require('../errors');

const base = crearServicio({
  modelo: Proveedor,
  idCampo: 'id_proveedor',
  entidad: 'Proveedor',
  usaTipos: true,
  validar: validarProveedor,
  busqueda: ['razon_social', 'numero_documento', 'tipo_documento', 'tipo_proveedor', 'correo', 'telefono', 'pais', 'representante_nombre'],
  filtros: ['tipo_proveedor', 'tipo_documento', 'pais'],
  resumenPor: ['tipo_proveedor'],
  csv: [
    { campo: 'id_proveedor', titulo: 'ID' },
    { campo: 'tipo_proveedor', titulo: 'Tipo de proveedor' },
    { campo: 'razon_social', titulo: 'Razón social' },
    { campo: 'tipo_documento', titulo: 'Tipo de documento' },
    { campo: 'numero_documento', titulo: 'Número de documento' },
    { campo: 'representante_nombre', titulo: 'Representante' },
    { campo: 'representante_correo', titulo: 'Correo del representante' },
    { campo: 'pais', titulo: 'País' },
    { campo: 'ciudad', titulo: 'Ciudad' },
    { campo: 'direccion', titulo: 'Dirección' },
    { campo: 'telefono', titulo: 'Teléfono' },
    { campo: 'correo', titulo: 'Correo' },
    { campo: 'estado', titulo: 'Estado' },
  ],
  async aFila(d) {
    const tipo = d.tipo_documento ? await tipoService.resolverCodigo(d.tipo_documento) : null;
    return {
      tipo_proveedor: d.tipo_proveedor,
      razon_social: d.razon_social,
      id_tipo_identificacion: tipo ? tipo.id_tipo_identificacion : null,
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
    if (!fila.numero_documento) return;
    const filtro = { id_tipo_identificacion: fila.id_tipo_identificacion, numero_documento: fila.numero_documento };
    if (idExcluido !== null) filtro.id_proveedor = ne(idExcluido);
    if (await Proveedor.findOne(filtro)) throw new DuplicadoError('Ya existe un proveedor con ese tipo y número de documento');
  },
});

// Cada proveedor trae sus documentos vigentes (documentos: [{ id_documento, tipo, nombre_archivo }]); al eliminarlo se van con él.
const conDocumentos = async (fila) => (await documentoService.adjuntarA('proveedor', [fila]))[0];

module.exports = {
  ...base,
  listar: async (query) => documentoService.adjuntarA('proveedor', await base.listar(query)),
  obtener: async (id) => conDocumentos(await base.obtener(id)),
  crear: async (body) => ({ ...(await base.crear(body)), documentos: [] }),
  actualizar: async (id, body) => conDocumentos(await base.actualizar(id, body)),
  eliminar: (id) =>
    transaccion(async () => {
      await documentoService.borrarDeDueno('proveedor', id);
      await base.eliminar(id);
    }),
};
