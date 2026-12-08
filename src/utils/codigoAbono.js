/** Código que identifica cada abono: ABO-001, ABO-002... */
const codigoAbono = (id) => `ABO-${String(id).padStart(3, '0')}`;
/** Código del pedido (el mismo que ve la web): PED-001... */
const codigoPedido = (id) => `PED-${String(id).padStart(3, '0')}`;

module.exports = { codigoAbono, codigoPedido };
