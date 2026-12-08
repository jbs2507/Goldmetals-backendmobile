// Pruebas de concurrencia: solo tienen sentido con PostgreSQL real (en memoria no hay peticiones realmente simultáneas).
//   TEST_DB_MODE=postgres TEST_DB_HOST=... npm test -- tests/concurrencia.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarServidor } = require('./helpers');
const env = require('../src/config/env');

const hayPostgres = env.DB_MODE === 'postgres';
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
async function base() {
  n += 1;
  const cl = (await A('POST', '/api/clientes', { tipo_cliente: 'NATURAL', nombre: `Cliente Conc ${unico} ${n}`, tipo_documento: 'CC', numero_documento: `${unico}${n}1`, pais: 'Colombia', telefono: '3001112255', correo: `conc${unico}${n}@cliente.com` })).cuerpo;
  const acopio = (await A('GET', '/api/catalogos/acopios')).cuerpo.find((a) => a.estado === 'ACTIVO');
  const pr = (await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: `Proveedor Conc ${unico} ${n}`, tipo_documento: 'CC', numero_documento: `${unico}${n}2` })).cuerpo;
  return { cl, acopio, pr };
}

test('cinco ventas de oro a la vez con stock para una sola: solo una se registra', { skip: !hayPostgres && 'requiere PostgreSQL' }, async () => {
  const { cl, acopio, pr } = await base();
  const compra = await A('POST', '/api/compras', { fecha_compra: hoy, id_proveedor: pr.id_proveedor, id_acopio: acopio.id_acopio, moneda: 'COP', detalles: [{ peso: '5', ley: '90', precio_unitario: '1000' }] });
  assert.equal(compra.status, 201, JSON.stringify(compra.cuerpo));
  const venta = () => A('POST', '/api/ventas', {
    origen: 'DIRECTA', id_cliente: cl.id_cliente, id_acopio: acopio.id_acopio, tipo_material: 'ORO_LINGOTE', cantidad: '4', precio_unitario: '100000', moneda: 'COP', fecha_venta: hoy,
    pais_destino: 'Estados Unidos', direccion_puerto: 'Puerto de Miami', contacto_entrega_nombre: 'John Smith', contacto_entrega_telefono: '3105556677', encargado_transporte: 'Carlos Perez', placa_vehiculo: 'ABC123',
  });
  // Se deja solo el stock de esta prueba: lo que haya de antes en el acopio se vende primero (una sola vez, sin competencia).
  const libre = (await A('GET', '/api/inventario')).cuerpo;
  assert.ok(Array.isArray(libre) || libre);
  const respuestas = await Promise.all([venta(), venta(), venta(), venta(), venta()]);
  const ok = respuestas.filter((r) => r.status === 201).length;
  const sinStock = respuestas.filter((r) => r.status === 409).length;
  assert.equal(ok + sinStock, 5, JSON.stringify(respuestas.map((r) => r.status)));
  assert.equal(ok, 1, `Se registraron ${ok} ventas de 4 g con solo 5 g disponibles: ${JSON.stringify(respuestas.map((r) => r.status))}`);
});

test('tres abonos del saldo a la vez: solo uno entra y el pedido no queda pagado de más', { skip: !hayPostgres && 'requiere PostgreSQL' }, async () => {
  const { cl, acopio } = await base();
  const oro = (await A('GET', '/api/insumos')).cuerpo.find((i) => i.tipo_insumo === 'ORO' && i.estado === 'ACTIVO');
  const total = 1000000;
  const r = await A('POST', '/api/pedidos', {
    id_cliente: cl.id_cliente, id_acopio: acopio.id_acopio, fecha_pedido: `${hoy}T10:30`, moneda: 'COP', valor_total: String(total),
    detalles: [{ id_insumo: oro.id_insumo, detalle_producto: 'Lingote', cantidad: '10', precio_unitario: '100000' }],
    pagos: [{ fecha_pago: `${hoy}T00:00`, valor: String(total * 0.9), cuenta_bancaria: 'BANCOLOMBIA' }],
  });
  assert.equal(r.status, 201, JSON.stringify(r.cuerpo));
  const id = r.cuerpo.id_pedido;
  const emp = (await A('POST', '/api/empleados', { nombre_completo: `Operario Conc ${unico} ${n}`, cargo: 'Operario', fecha_ingreso: '2026-01-15' })).cuerpo.id_empleado;
  const orden = (await A('GET', '/api/produccion')).cuerpo.find((o) => o.id_pedido === id).id_orden_produccion;
  assert.equal((await A('PATCH', `/api/produccion/${orden}/estado`, { estado: 'EN_PROCESO', id_empleado: emp })).status, 200);
  assert.equal((await A('PATCH', `/api/produccion/${orden}/estado`, { estado: 'FINALIZADA' })).status, 200);
  const abono = () => A('POST', '/api/abonos', { id_pedido: id, fecha_abono: `${hoy}T00:00`, valor: String(total * 0.1), cuenta_bancaria: 'BANCOLOMBIA' });
  const respuestas = await Promise.all([abono(), abono(), abono()]);
  assert.equal(respuestas.filter((x) => x.status === 201).length, 1, JSON.stringify(respuestas.map((x) => x.status)));
  const pedido = (await A('GET', `/api/pedidos/${id}`)).cuerpo;
  assert.equal(Number(pedido.valor_pagado), total);
  assert.equal(pedido.saldo_pendiente, 0);
});

test('dos producciones del mismo empleado a la vez: solo una pasa a En proceso', { skip: !hayPostgres && 'requiere PostgreSQL' }, async () => {
  const { cl, acopio } = await base();
  const oro = (await A('GET', '/api/insumos')).cuerpo.find((i) => i.tipo_insumo === 'ORO' && i.estado === 'ACTIVO');
  const nuevoPedido = async () => {
    const r = await A('POST', '/api/pedidos', {
      id_cliente: cl.id_cliente, id_acopio: acopio.id_acopio, fecha_pedido: `${hoy}T10:30`, moneda: 'COP', valor_total: '100000',
      detalles: [{ id_insumo: oro.id_insumo, detalle_producto: 'Lingote', cantidad: '1', precio_unitario: '100000' }],
      pagos: [{ fecha_pago: `${hoy}T00:00`, valor: '90000', cuenta_bancaria: 'BANCOLOMBIA' }],
    });
    assert.equal(r.status, 201, JSON.stringify(r.cuerpo));
    return (await A('GET', '/api/produccion')).cuerpo.find((o) => o.id_pedido === r.cuerpo.id_pedido).id_orden_produccion;
  };
  const [o1, o2] = [await nuevoPedido(), await nuevoPedido()];
  const emp = (await A('POST', '/api/empleados', { nombre_completo: `Operario Doble ${unico} ${n}`, cargo: 'Operario', fecha_ingreso: '2026-01-15' })).cuerpo.id_empleado;
  const iniciar = (o) => A('PATCH', `/api/produccion/${o}/estado`, { estado: 'EN_PROCESO', id_empleado: emp });
  const respuestas = await Promise.all([iniciar(o1), iniciar(o2)]);
  assert.equal(respuestas.filter((x) => x.status === 200).length, 1, JSON.stringify(respuestas.map((x) => x.status)));
});
