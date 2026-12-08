const { Errores, texto } = require('./campos');
const { hoyISO } = require('../utils/fechaUtils');

const MONEDAS = ['COP', 'USD'];
const ESTADOS_VENTA = ['REGISTRADA', 'DESPACHADA', 'ENTREGADA', 'ANULADA'];
const ORIGENES = ['DIRECTA', 'PEDIDO'];
const MATERIALES = ['ORO_LINGOTE', 'ARENAS_POLIMETALICAS'];
const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;

const vacio = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
const idPositivo = (v) => (vacio(v) ? null : /^\d+$/.test(String(v).trim()) && Number(v) > 0 ? Number(v) : NaN);
const redondear2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

function numero(valor, decimales) {
  if (vacio(valor)) return null;
  const n = Number(valor);
  if (!Number.isFinite(n)) return NaN;
  const f = 10 ** decimales;
  return Math.abs(n * f - Math.round(n * f)) < 1e-6 ? n : NaN;
}

function fechaValida(valor) {
  const t = texto(valor);
  if (!RE_FECHA.test(t)) return null;
  const d = new Date(`${t}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === t ? t : null;
}

/**
 * Venta directa de ORO o venta de un PEDIDO (oro o arenas polimetálicas); crear y editar reciben todos los datos.
 * El valor total lo calcula el servidor: cantidad × precio unitario. En las ventas de pedido el cliente y el acopio los
 * toma el servidor del pedido, y las arenas llevan su ley (g/t). El transporte (encargado y placa) va completo o no va.
 *  - fechaOriginal: al editar, la fecha que ya tenía (la regla "no posterior a hoy" solo se revisa si la cambian).
 */
function validarVenta(body = {}, { creacion = true, fechaOriginal = null } = {}) {
  const e = new Errores();

  const origen = vacio(body.origen) ? 'DIRECTA' : texto(body.origen).toUpperCase();
  if (!ORIGENES.includes(origen)) e.agregar('origen', 'El origen de la venta debe ser DIRECTA o PEDIDO');

  let id_pedido = null;
  if (origen === 'PEDIDO') {
    id_pedido = idPositivo(body.id_pedido);
    if (!id_pedido) e.agregar('id_pedido', 'Selecciona el pedido');
  }

  // Material: la venta directa es solo de oro; la de pedido puede ser de oro o de arenas (y las arenas llevan su ley).
  const tipo_material = vacio(body.tipo_material) ? 'ORO_LINGOTE' : texto(body.tipo_material).toUpperCase();
  if (!MATERIALES.includes(tipo_material)) e.agregar('tipo_material', 'El material debe ser ORO_LINGOTE o ARENAS_POLIMETALICAS');
  else if (origen === 'DIRECTA' && tipo_material !== 'ORO_LINGOTE') e.agregar('tipo_material', 'La venta directa es solo de oro');
  let ley = null;
  if (tipo_material === 'ARENAS_POLIMETALICAS') {
    ley = numero(body.ley, 6);
    if (ley === null || Number.isNaN(ley) || ley <= 0) {
      e.agregar('ley', 'Ingresa la ley de las arenas en g/t (mayor a 0, máximo 6 decimales)');
      ley = null;
    } else if (ley > 1e9) {
      e.agregar('ley', 'La ley es demasiado grande');
    }
  }

  // En la venta de pedido el cliente y el acopio salen del pedido; en la directa se eligen.
  const id_cliente = idPositivo(body.id_cliente);
  if (!id_cliente && origen !== 'PEDIDO') e.agregar('id_cliente', 'Selecciona el cliente');
  const id_acopio = idPositivo(body.id_acopio);
  if (!id_acopio && origen !== 'PEDIDO') e.agregar('id_acopio', 'Selecciona el acopio de origen');

  const cantidad = numero(body.cantidad, 6);
  if (cantidad === null) e.agregar('cantidad', 'Ingresa la cantidad');
  else if (Number.isNaN(cantidad) || cantidad <= 0) e.agregar('cantidad', 'La cantidad debe ser un número mayor a 0 (máximo 6 decimales)');
  else if (cantidad > 1e9) e.agregar('cantidad', 'La cantidad es demasiado grande');

  const precio_unitario = numero(body.precio_unitario, 6);
  if (precio_unitario === null) e.agregar('precio_unitario', 'Ingresa el precio unitario');
  else if (Number.isNaN(precio_unitario) || precio_unitario < 0) e.agregar('precio_unitario', 'El precio no puede ser negativo (máximo 6 decimales)');

  const cantidadOk = cantidad !== null && !Number.isNaN(cantidad) && cantidad > 0;
  const precioOk = precio_unitario !== null && !Number.isNaN(precio_unitario) && precio_unitario >= 0;
  const precio = cantidadOk && precioOk ? redondear2(cantidad * precio_unitario) : null;
  if (precio !== null && precio > 9999999999999999) e.agregar('precio_unitario', 'El valor total es demasiado grande');

  const moneda = texto(body.moneda).toUpperCase();
  if (!MONEDAS.includes(moneda)) e.agregar('moneda', 'La moneda debe ser COP o USD');
  let tasa_cambio = null;
  if (moneda === 'USD') {
    tasa_cambio = numero(body.tasa_cambio, 6);
    if (tasa_cambio === null || Number.isNaN(tasa_cambio) || tasa_cambio <= 0) {
      e.agregar('tasa_cambio', 'Ingresa la tasa de cambio para convertir los dólares');
      tasa_cambio = null;
    }
  }

  const fecha = fechaValida(body.fecha_venta);
  if (!fecha) e.agregar('fecha_venta', 'Ingresa la fecha de la venta (AAAA-MM-DD)');
  else if (creacion || fecha !== fechaOriginal) {
    // Igual que el formulario de la web: se admite hoy o una fecha anterior, nunca una futura.
    if (fecha > hoyISO()) e.agregar('fecha_venta', 'La fecha de venta no puede ser posterior a hoy');
  }

  const pais_destino = texto(body.pais_destino).replace(/\s+/g, ' ');
  if (pais_destino.length < 2) e.agregar('pais_destino', 'Selecciona el país de destino');
  else if (pais_destino.length > 80) e.agregar('pais_destino', 'El país no puede superar 80 caracteres');

  const direccion_puerto = texto(body.direccion_puerto);
  if (direccion_puerto.length < 5) e.agregar('direccion_puerto', 'Ingresa la dirección o puerto de entrega (mínimo 5 caracteres)');
  else if (direccion_puerto.length > 255) e.agregar('direccion_puerto', 'La dirección no puede superar 255 caracteres');

  const contacto_entrega_nombre = texto(body.contacto_entrega_nombre).replace(/\s+/g, ' ');
  if (contacto_entrega_nombre.length < 3) e.agregar('contacto_entrega_nombre', 'Ingresa el nombre del contacto de entrega (mínimo 3 caracteres)');
  else if (contacto_entrega_nombre.length > 150) e.agregar('contacto_entrega_nombre', 'El nombre no puede superar 150 caracteres');

  const contacto_entrega_telefono = texto(body.contacto_entrega_telefono);
  if (!/^\d{7,15}$/.test(contacto_entrega_telefono)) e.agregar('contacto_entrega_telefono', 'El teléfono del contacto debe tener entre 7 y 15 dígitos');

  // Transporte: encargado y placa van juntos (o ninguno).
  const encargado = texto(body.encargado_transporte).replace(/\s+/g, ' ');
  const placaTexto = texto(body.placa_vehiculo).toUpperCase().replace(/\s+/g, ' ');
  let encargado_transporte = null;
  let placa_vehiculo = null;
  if (encargado || placaTexto) {
    if (encargado.length < 3 || encargado.length > 150) e.agregar('encargado_transporte', 'Ingresa el encargado del transporte (3 a 150 caracteres)');
    else encargado_transporte = encargado;
    if (!/^[A-Z0-9][A-Z0-9 -]{2,29}$/.test(placaTexto)) e.agregar('placa_vehiculo', 'Ingresa una placa válida (letras, números y guion)');
    else placa_vehiculo = placaTexto;
  }

  const estado = vacio(body.estado) ? null : texto(body.estado).toUpperCase();
  if (estado !== null && !ESTADOS_VENTA.includes(estado)) e.agregar('estado', 'Estado no válido');
  else if (creacion && estado !== null && estado !== 'REGISTRADA') e.agregar('estado', 'Una venta nueva nace REGISTRADA');

  e.lanzar();
  return {
    origen, id_pedido, tipo_material, ley, id_cliente, id_acopio, cantidad, precio_unitario, precio, moneda, tasa_cambio, fecha_venta: fecha, pais_destino,
    direccion_puerto, contacto_entrega_nombre, contacto_entrega_telefono, encargado_transporte, placa_vehiculo, estado,
  };
}

/** Cambio de estado: PATCH /ventas/:id/estado. Anular exige el motivo. */
function validarCambioEstadoVenta(body = {}) {
  const e = new Errores();
  const estado = texto(body.estado).toUpperCase();
  if (!ESTADOS_VENTA.includes(estado)) e.agregar('estado', 'El estado debe ser REGISTRADA, DESPACHADA, ENTREGADA o ANULADA');
  const motivo = texto(body.motivo);
  if (estado === 'ANULADA') {
    if (motivo.length < 5) e.agregar('motivo', 'Escribe el motivo de la anulación (mínimo 5 caracteres)');
    else if (motivo.length > 255) e.agregar('motivo', 'El motivo no puede superar 255 caracteres');
  }
  e.lanzar();
  return { estado, motivo: motivo || null };
}

module.exports = { validarVenta, validarCambioEstadoVenta, ESTADOS_VENTA };
