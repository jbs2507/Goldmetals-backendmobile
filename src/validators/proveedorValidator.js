const { Errores, texto, validarCorreo, validarTelefono, validarEstado } = require('./campos');
const { validarDocumento, PERSONAS } = require('./documentoValidator');

/**
 * Valida un proveedor completo. Para editar, el service mezcla lo guardado con lo nuevo y valida el resultado.
 * Tiene los mismos datos que un cliente (contacto, país, ciudad, dirección y representante legal). En el servidor son
 * opcionales para no romper los proveedores que ya estaban guardados con solo documento y nombre; el formulario de la web
 * es el que los pide al registrar o editar.
 */
function validarProveedor(body = {}) {
  const e = new Errores();

  const tipo = texto(body.tipo_proveedor).toUpperCase();
  if (!PERSONAS.includes(tipo)) e.agregar('tipo_proveedor', 'El tipo de proveedor debe ser NATURAL o JURIDICA');

  const razon = texto(body.razon_social);
  if (razon.length < 3) e.agregar('razon_social', 'Escribe el nombre o razón social (mínimo 3 caracteres)');
  else if (razon.length > 200) e.agregar('razon_social', 'No puede superar 200 caracteres');

  const doc = validarDocumento(e, {
    tipo: body.tipo_documento,
    numero: body.numero_documento,
    persona: PERSONAS.includes(tipo) ? tipo : null,
    obligatorio: false,
  });

  const pais = texto(body.pais) || null;
  if (pais && (pais.length < 2 || pais.length > 80)) e.agregar('pais', 'El país debe tener entre 2 y 80 caracteres');

  const telefono = validarTelefono(e, body.telefono) || null;
  const correo = texto(body.correo) ? validarCorreo(e, body.correo) : null;

  const ciudad = texto(body.ciudad) || null;
  if (ciudad && (ciudad.length < 2 || ciudad.length > 80)) e.agregar('ciudad', 'La ciudad debe tener entre 2 y 80 caracteres');
  const direccion = texto(body.direccion) || null;
  if (direccion && (direccion.length < 5 || direccion.length > 200)) e.agregar('direccion', 'La dirección debe tener entre 5 y 200 caracteres');

  // El representante legal solo aplica a personas jurídicas.
  let representanteNombre = texto(body.representante_nombre) || null;
  let representanteCorreo = texto(body.representante_correo) ? validarCorreo(e, body.representante_correo, 'representante_correo') : null;
  let representanteDocumento = texto(body.representante_documento).replace(/[.\s]/g, '') || null;
  if (representanteDocumento && !/^\d{5,15}$/.test(representanteDocumento)) {
    e.agregar('representante_documento', 'La cédula debe tener solo números (entre 5 y 15 dígitos)');
  }
  if (tipo === 'NATURAL') {
    if (representanteNombre) e.agregar('representante_nombre', 'El representante solo aplica a personas jurídicas');
    if (representanteCorreo) e.agregar('representante_correo', 'El representante solo aplica a personas jurídicas');
    representanteNombre = null;
    representanteCorreo = null;
    representanteDocumento = null;
  } else if (representanteNombre && (representanteNombre.length < 3 || representanteNombre.length > 150)) {
    e.agregar('representante_nombre', 'El nombre del representante debe tener entre 3 y 150 caracteres');
  }

  const estado = body.estado === undefined || body.estado === null ? 'ACTIVO' : body.estado;
  validarEstado(e, estado);

  e.lanzar();
  return {
    tipo_proveedor: tipo,
    razon_social: razon,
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

module.exports = { validarProveedor };
