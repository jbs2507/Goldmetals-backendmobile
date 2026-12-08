const { Errores } = require('./campos');
const { fechaHora, numero, idPositivo, CUENTAS, METODOS_PAGO_PEDIDO } = require('./pedidoValidator');
const { texto } = require('./campos');

const MAX_VALOR = 9999999999999999;

/** Un abono nuevo: POST /abonos. La fecha es la que escribe la persona (hora de Colombia); no puede ser futura. */
function validarAbono(body = {}) {
  const e = new Errores();
  const x = body && typeof body === 'object' ? body : {};

  const id_pedido = idPositivo(x.id_pedido);
  if (!id_pedido) e.agregar('id_pedido', 'Selecciona el pedido');

  const f = fechaHora(x.fecha_abono ?? x.fecha_pago);
  if (!f) e.agregar('fecha_abono', 'Ingresa la fecha del abono');
  else if (new Date(f.iso).getTime() > Date.now() + 5 * 60 * 1000) e.agregar('fecha_abono', 'La fecha del abono no puede ser futura');

  const valor = numero(x.valor, 2);
  if (valor === null || Number.isNaN(valor) || valor <= 0) e.agregar('valor', 'El valor del abono debe ser mayor a 0 (máximo 2 decimales)');
  else if (valor > MAX_VALOR) e.agregar('valor', 'El valor del abono es demasiado grande');

  const metodo = texto(x.metodo_pago).toUpperCase() || METODOS_PAGO_PEDIDO[0];
  if (!METODOS_PAGO_PEDIDO.includes(metodo)) e.agregar('metodo_pago', 'Selecciona el método de pago (Transferencia o Efectivo)');

  const cuenta = texto(x.cuenta_bancaria).toUpperCase();
  if (metodo === 'TRANSFERENCIA' && !CUENTAS.includes(cuenta)) {
    e.agregar('cuenta_bancaria', 'Selecciona la cuenta bancaria (Bancolombia o Davivienda)');
  }

  e.lanzar();
  return { id_pedido, fecha_abono: f.iso, valor, cuenta_bancaria: metodo === 'TRANSFERENCIA' ? cuenta : null, metodo_pago: metodo };
}

module.exports = { validarAbono };
