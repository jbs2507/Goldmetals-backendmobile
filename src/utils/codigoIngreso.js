/** Código que identifica cada ingreso de insumo: ORO-001... para el oro y POL-001... para el material polimetálico (el mismo que ve Insumos). */
const codigoIngreso = (tipoInsumo, idMovimiento) => `${tipoInsumo === 'ORO' ? 'ORO' : 'POL'}-${String(idMovimiento).padStart(3, '0')}`;

module.exports = { codigoIngreso };
