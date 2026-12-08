// Criterios especiales para buscar: los modelos reciben objetos { campo: valor }.
//   Usuario.findOne({ correo: ci('Admin@x.com') })        -> sin importar mayúsculas ni espacios
//   Rol.findOne({ nombre: ci('Auditor'), id_rol: ne(5) }) -> y distinto del id 5
const ci = (valor) => ({ __op: 'ci', valor });
const ne = (valor) => ({ __op: 'ne', valor });
//   OrdenProduccion.findAll({ id_detalle_pedido: en([4, 7, 9]) })  -> cualquiera de esos valores (una sola consulta, no una por id)
//   Venta.findAll({ fecha_venta: desde('2026-05-01') })            -> de esa fecha en adelante (inclusive)
const en = (valores) => ({ __op: 'en', valores: [...valores] });
const desde = (valor) => ({ __op: 'gte', valor });

module.exports = { ci, ne, en, desde };
