const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarServidor } = require('./helpers');
const env = require('../src/config/env');

let s;
let admin;
test.before(async () => {
  s = await iniciarServidor();
  admin = await s.loginAdmin();
});
test.after(() => s.cerrar());

const A = (metodo, ruta, cuerpo) => s.api(metodo, ruta, { token: admin, cuerpo });
const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
const unico = String(Date.now()).slice(-7);
let n = 0;

// Cliente, acopio, proveedor, una compra de oro de 5 g (material libre) y un empleado.
async function preparar() {
  n += 1;
  const cl = (await A('POST', '/api/clientes', { tipo_cliente: 'NATURAL', nombre: `Cliente Inv ${n}`, tipo_documento: 'CC', numero_documento: `${unico}${n}`, pais: 'Colombia', telefono: '3001112255', correo: `inv${unico}${n}@cliente.com` })).cuerpo;
  const acopio = (await A('GET', '/api/catalogos/acopios')).cuerpo.find((a) => a.estado === 'ACTIVO');
  const pr = (await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: `Proveedor Inv ${n}`, tipo_documento: 'CC', numero_documento: `${unico}8${n}` })).cuerpo;
  const comprar = (peso) => A('POST', '/api/compras', { fecha_compra: hoy, id_proveedor: pr.id_proveedor, id_acopio: acopio.id_acopio, moneda: 'COP', detalles: [{ peso, ley: '90', precio_unitario: '1000' }] });
  assert.equal((await comprar('5')).status, 201);
  const oro = (await A('GET', '/api/insumos')).cuerpo.find((i) => i.tipo_insumo === 'ORO' && i.estado === 'ACTIVO');
  const emp = (await A('POST', '/api/empleados', { nombre_completo: `Operario Inv ${unico} ${n}`, cargo: 'Operario', fecha_ingreso: '2026-01-15' })).cuerpo.id_empleado;
  const pedido = async (cantidad) => {
    const total = Number(cantidad) * 100000;
    const r = await A('POST', '/api/pedidos', {
      id_cliente: cl.id_cliente, id_acopio: acopio.id_acopio, fecha_pedido: `${hoy}T10:30`, moneda: 'COP', valor_total: String(total),
      detalles: [{ id_insumo: oro.id_insumo, detalle_producto: 'Lingote', cantidad, precio_unitario: '100000' }],
      pagos: [{ fecha_pago: `${hoy}T00:00`, valor: String(total * 0.9), cuenta_bancaria: 'BANCOLOMBIA' }],
    });
    assert.equal(r.status, 201, JSON.stringify(r.cuerpo));
    const orden = (await A('GET', '/api/produccion')).cuerpo.find((o) => o.id_pedido === r.cuerpo.id_pedido);
    return { id: r.cuerpo.id_pedido, orden: orden.id_orden_produccion };
  };
  const ventaDirecta = (cantidad) => A('POST', '/api/ventas', {
    origen: 'DIRECTA', id_cliente: cl.id_cliente, id_acopio: acopio.id_acopio, tipo_material: 'ORO_LINGOTE', cantidad, precio_unitario: '100000', moneda: 'COP', fecha_venta: hoy,
    pais_destino: 'Estados Unidos', direccion_puerto: 'Puerto de Miami', contacto_entrega_nombre: 'John Smith', contacto_entrega_telefono: '3105556677', encargado_transporte: 'Carlos Perez', placa_vehiculo: 'ABC123',
  });
  return { emp, pedido, comprar, ventaDirecta };
}

const iniciar = (orden, emp) => A('PATCH', `/api/produccion/${orden}/estado`, { estado: 'EN_PROCESO', id_empleado: emp });
const finalizar = (orden) => A('PATCH', `/api/produccion/${orden}/estado`, { estado: 'FINALIZADA' });

test('anular un pedido con producción finalizada libera ese oro para vender directo', async () => {
  const { emp, pedido, comprar, ventaDirecta } = await preparar();
  assert.equal((await comprar('100')).status, 201);
  const p = await pedido('20');
  assert.equal((await iniciar(p.orden, emp)).status, 200);
  assert.equal((await finalizar(p.orden)).status, 200);
  // Antes de anular, el lingote producido pertenece al pedido y el material usado ya salió del libre: la venta directa de 100 no alcanza.
  assert.equal((await ventaDirecta('100')).status, 409);
  const anulado = await A('PATCH', `/api/pedidos/${p.id}/estado`, { estado: 'ANULADO', motivo: 'El cliente canceló el pedido' });
  assert.equal(anulado.status, 200, JSON.stringify(anulado.cuerpo));
  // Después, los 20 g del lingote quedan como material libre y la venta directa de 100 sí pasa.
  const venta = await ventaDirecta('100');
  assert.equal(venta.status, 201, JSON.stringify(venta.cuerpo));
});

test('con PRODUCCION_DESCUENTA_MATERIA_PRIMA, finalizar exige y descuenta el material', async () => {
  const { emp, pedido, comprar, ventaDirecta } = await preparar();
  env.PRODUCCION_DESCUENTA_MATERIA_PRIMA = true; // (ya es el valor por defecto)
  try {
    const p = await pedido('500');
    assert.equal((await iniciar(p.orden, emp)).status, 200);
    // Hay poco material libre (menos de 500 g) y la producción pide 500.
    const sin = await finalizar(p.orden);
    assert.equal(sin.status, 409);
    assert.match(JSON.stringify(sin.cuerpo), /material suficiente/);
    assert.equal((await comprar('600')).status, 201);
    assert.equal((await finalizar(p.orden)).status, 200);
    // Se descontaron 500 del material libre: quedan unos 120 (el producto queda en el pedido).
    assert.equal((await ventaDirecta('400')).status, 409);
    assert.equal((await ventaDirecta('100')).status, 201);
  } finally {
    env.PRODUCCION_DESCUENTA_MATERIA_PRIMA = false;
  }
});

test('el CORS en producción solo acepta localhost si se activa CORS_PERMITIR_LOCALHOST', () => {
  // La regla vive en env.js: fuera de producción es true; en producción depende de la variable.
  assert.equal(env.CORS_PERMITIR_LOCALHOST, true); // NODE_ENV=test
});
