const { Errores, texto } = require('./campos');
const { hoyISO } = require('../utils/fechaUtils');
const { idPositivo, vacio } = require('./pedidoValidator');

const ESTADOS_PRODUCCION = ['PENDIENTE', 'EN_PROCESO', 'FINALIZADA', 'ANULADA'];
const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Cambio de estado de una orden (PATCH /produccion/:id/estado): iniciar (EN_PROCESO), finalizar o anular.
 * - Al iniciar (EN_PROCESO) hay que indicar el empleado encargado (un empleado solo puede estar a cargo de una producción a la vez).
 * - Al finalizar, lo producido es siempre la cantidad del pedido (la pone el sistema); se puede indicar la fecha.
 *   El empleado es el que quedó a cargo al iniciar (solo se acepta aquí en órdenes iniciadas antes de que existiera ese dato).
 */
function validarCambioEstadoProduccion(body = {}) {
  const e = new Errores();
  const estado = texto(body.estado).toUpperCase();
  if (!['EN_PROCESO', 'FINALIZADA', 'ANULADA'].includes(estado)) {
    e.agregar('estado', ESTADOS_PRODUCCION.includes(estado) ? 'Una orden no puede volver a ese estado' : 'El estado debe ser EN_PROCESO, FINALIZADA o ANULADA');
  }

  const motivo = texto(body.motivo);
  if (estado === 'ANULADA') {
    if (motivo.length < 5) e.agregar('motivo', 'Escribe el motivo de la anulación (mínimo 5 caracteres)');
    else if (motivo.length > 255) e.agregar('motivo', 'El motivo no puede superar 255 caracteres');
  } else if (motivo.length > 255) {
    // En los demás estados el texto son las observaciones del cambio (opcionales).
    e.agregar('motivo', 'Las observaciones no pueden superar 255 caracteres');
  }

  let fecha_produccion = null;
  let id_empleado = null;
  if (estado === 'EN_PROCESO' || estado === 'FINALIZADA') {
    if (!vacio(body.id_empleado)) {
      id_empleado = idPositivo(body.id_empleado);
      if (!id_empleado) e.agregar('id_empleado', 'Empleado no válido');
    }
  }
  if (estado === 'FINALIZADA' && !vacio(body.fecha_produccion)) {
    fecha_produccion = texto(body.fecha_produccion);
    if (!RE_FECHA.test(fecha_produccion) || new Date(`${fecha_produccion}T00:00:00Z`).toISOString().slice(0, 10) !== fecha_produccion) e.agregar('fecha_produccion', 'La fecha de producción no es válida (AAAA-MM-DD)');
    else if (fecha_produccion > hoyISO()) e.agregar('fecha_produccion', 'La fecha de producción no puede ser posterior a hoy');
  }
  e.lanzar();
  return { estado, motivo: motivo || null, fecha_produccion, id_empleado };
}

module.exports = { validarCambioEstadoProduccion, ESTADOS_PRODUCCION };
