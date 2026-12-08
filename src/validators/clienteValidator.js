const { Errores, texto, validarCorreo, validarTelefono, validarEstado } = require('./campos');
const { validarDocumento, PERSONAS } = require('./documentoValidator');

function validarCliente(body = {}) {
  const e = new Errores();

  const tipo = texto(body.tipo_cliente).toUpperCase();
  if (!PERSONAS.includes(tipo)) e.agregar('tipo_cliente', 'El tipo de cliente debe ser NATURAL o JURIDICA');

  const nombre = texto(body.nombre);
  if (nombre.length < 3) e.agregar('nombre', 'Escribe el nombre o razón social (mínimo 3 caracteres)');
  else if (nombre.length > 200) e.agregar('nombre', 'No puede superar 200 caracteres');

  const doc = validarDocumento(e, {
    tipo: body.tipo_documento,
    numero: body.numero_documento,
    persona: PERSONAS.includes(tipo) ? tipo : null,
    obligatorio: true,
  });

  const pais = texto(body.pais);
  if (pais.length < 2) e.agregar('pais', 'Escribe el país');
  else if (pais.length > 80) e.agregar('pais', 'No puede superar 80 caracteres');

  const telefono = validarTelefono(e, body.telefono);
  if (!telefono && !e.lista.some((x) => x.campo === 'telefono')) e.agregar('telefono', 'Escribe el teléfono');

  const correo = validarCorreo(e, body.correo);

  // Datos que usa el contrato de colaboración. Son opcionales: si faltan, se piden al generar el contrato.
  const ciudad = texto(body.ciudad) || null;
  if (ciudad && (ciudad.length < 2 || ciudad.length > 80)) e.agregar('ciudad', 'La ciudad debe tener entre 2 y 80 caracteres');
  const direccion = texto(body.direccion) || null;
  if (direccion && (direccion.length < 5 || direccion.length > 200)) e.agregar('direccion', 'La dirección debe tener entre 5 y 200 caracteres');
  let representanteDocumento = texto(body.representante_documento).replace(/[.\s]/g, '') || null;
  if (representanteDocumento && !/^\d{5,15}$/.test(representanteDocumento)) e.agregar('representante_documento', 'La cédula debe tener solo números (entre 5 y 15 dígitos)');

  // El representante solo aplica a personas jurídicas.
  let representanteNombre = texto(body.representante_nombre) || null;
  let representanteCorreo = texto(body.representante_correo) ? validarCorreo(e, body.representante_correo, 'representante_correo') : null;
  if (tipo === 'NATURAL') {
    if (representanteNombre) e.agregar('representante_nombre', 'El representante solo aplica a personas jurídicas');
    if (representanteCorreo) e.agregar('representante_correo', 'El representante solo aplica a personas jurídicas');
  } else if (representanteNombre && (representanteNombre.length < 3 || representanteNombre.length > 150)) {
    e.agregar('representante_nombre', 'El nombre del representante debe tener entre 3 y 150 caracteres');
  }
  if (tipo === 'NATURAL') { representanteNombre = null; representanteCorreo = null; representanteDocumento = null; }

  const estado = body.estado === undefined || body.estado === null ? 'ACTIVO' : body.estado;
  validarEstado(e, estado);

  e.lanzar();
  return {
    tipo_cliente: tipo,
    nombre,
    ...doc,
    representante_nombre: representanteNombre,
    representante_correo: representanteCorreo,
    representante_documento: representanteDocumento,
    ciudad,
    direccion,
    pais,
    telefono,
    correo,
    estado,
  };
}

module.exports = { validarCliente };
