const { texto } = require('./campos');

// Qué documentos admite cada tipo de persona (igual que la web).
const DOCUMENTOS_POR_PERSONA = {
  JURIDICA: ['NIT', 'EXTRANJERO'],
  NATURAL: ['CC', 'CE', 'PASAPORTE', 'PEP', 'PPT'],
};
const TIPOS_DOCUMENTO = ['NIT', 'CC', 'CE', 'TI', 'PASAPORTE', 'PEP', 'PPT', 'EXTRANJERO'];
const SOLO_DIGITOS = ['NIT', 'CC', 'CE', 'TI']; // el guion se permite por el dígito de verificación
const PERSONAS = ['NATURAL', 'JURIDICA'];

const RE_DIGITOS = /^[0-9]+(-[0-9]+)?$/;
const RE_ALFANUM = /^[A-Za-z0-9-]+$/;

/**
 * Valida el par tipo de documento + número.
 *  - persona: NATURAL | JURIDICA para limitar los tipos permitidos (null = cualquiera).
 *  - obligatorio: si es false, se puede dejar vacío, pero no uno sin el otro.
 * Devuelve { tipo_documento, numero_documento } (null cuando están vacíos).
 */
function validarDocumento(e, { tipo, numero, persona = null, obligatorio = false }) {
  const t = texto(tipo).toUpperCase();
  const n = texto(numero);

  if (!t && !n) {
    if (obligatorio) {
      e.agregar('tipo_documento', 'Selecciona el tipo de documento');
      e.agregar('numero_documento', 'Escribe el número de documento');
    }
    return { tipo_documento: null, numero_documento: null };
  }
  if (!t) {
    e.agregar('tipo_documento', 'Selecciona el tipo de documento');
    return { tipo_documento: null, numero_documento: n || null };
  }
  if (!TIPOS_DOCUMENTO.includes(t)) {
    e.agregar('tipo_documento', `Tipo de documento no válido. Usa: ${TIPOS_DOCUMENTO.join(', ')}`);
    return { tipo_documento: t, numero_documento: n || null };
  }
  const permitidos = persona && DOCUMENTOS_POR_PERSONA[persona];
  if (permitidos && !permitidos.includes(t)) {
    e.agregar('tipo_documento', `Para una persona ${persona === 'JURIDICA' ? 'jurídica' : 'natural'} el documento debe ser: ${permitidos.join(', ')}`);
  }
  if (!n) {
    e.agregar('numero_documento', 'Escribe el número de documento');
  } else if (SOLO_DIGITOS.includes(t)) {
    if (!RE_DIGITOS.test(n)) e.agregar('numero_documento', 'Solo números (y guion para el dígito de verificación)');
    else if (n.length < 5 || n.length > 20) e.agregar('numero_documento', 'Debe tener entre 5 y 20 caracteres');
  } else if (!RE_ALFANUM.test(n)) {
    e.agregar('numero_documento', 'Solo letras, números y guion');
  } else if (n.length < 4 || n.length > 30) {
    e.agregar('numero_documento', 'Debe tener entre 4 y 30 caracteres');
  }
  return { tipo_documento: t, numero_documento: n || null };
}

module.exports = { validarDocumento, DOCUMENTOS_POR_PERSONA, TIPOS_DOCUMENTO, PERSONAS };
