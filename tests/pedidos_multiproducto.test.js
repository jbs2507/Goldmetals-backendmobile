const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarServidor } = require('./helpers');

let s;
let admin;
test.before(async () => {
  s = await iniciarServidor();
  admin = await s.loginAdmin();
});
test.after(() => s.cerrar());

const A = (metodo, ruta, cuerpo) => s.api(metodo, ruta, { token: admin, cuerpo });
const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
let n = 0;
const unico = String(Date.now()).slice(-7); // el documento y los nombres no se repiten si la base ya tiene datos

// Prepara cliente, oro, arena y dos empleados; devuelve funciones para crear pedidos de 1 o 2 productos.
async function preparar() {
  n += 1;
  const cl = await A('POST', '/api/clientes', { tipo_cliente: 'NATURAL', nombre: `Cliente Multi ${n}`, tipo_documento: 'CC', numero_documento: `${unico}${n}`, pais: 'Colombia', telefono: '3001112255', correo: `multi${unico}${n}@cliente.com` });
  assert.equal(cl.status, 201);
  const acopio1 = (await A('GET', '/api/catalogos/acopios')).cuerpo.find((a) => a.estado === 'ACTIVO');
  let oro = (await A('GET', '/api/insumos')).cuerpo.find((i) => i.tipo_insumo === 'ORO' && i.estado === 'ACTIVO');
  if (!oro) {
    const pr = await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: 'Proveedor Multi', tipo_documento: 'CC', numero_documento: `${unico}9` });
    assert.equal((await A('POST', '/api/compras', { fecha_compra: hoy, id_proveedor: pr.cuerpo.id_proveedor, id_acopio: acopio1.id_acopio, moneda: 'COP', detalles: [{ peso: '100000', ley: '90', precio_unitario: '1000' }] })).status, 201);
    oro = (await A('GET', '/api/insumos')).cuerpo.find((i) => i.tipo_insumo === 'ORO');
  }
  assert.equal((await A('POST', '/api/inventario/materiales', { nombre: `Arena multi ${unico} ${n}`, cantidad: '10', id_mina: acopio1.id_mina, id_acopio: acopio1.id_acopio, fecha_ingreso: hoy })).status, 201);
  const arena = (await A('GET', '/api/catalogos/insumos')).cuerpo.find((i) => i.nombre === `Arena multi ${unico} ${n}`);
  const emp = async (nombre) => (await A('POST', '/api/empleados', { nombre_completo: `${nombre} ${unico} ${n}`, cargo: 'Operario', fecha_ingreso: '2026-01-15' })).cuerpo.id_empleado;
  const e1 = await emp('Operario A');
  const e2 = await emp('Operario B');

  const lineaOro = { id_insumo: oro.id_insumo, detalle_producto: 'Lingote', cantidad: '20', precio_unitario: '100000' };
  const lineaArena = { id_insumo: arena.id_insumo, producto: 'Arenas', detalle_producto: 'Molidas', cantidad: '500', precio_unitario: '1000' };
  const pedido = async (lineas) => {
    const total = lineas.reduce((t, l) => t + Number(l.cantidad) * Number(l.precio_unitario), 0);
    const r = await A('POST', '/api/pedidos', {
      id_cliente: cl.cuerpo.id_cliente, id_acopio: acopio1.id_acopio, fecha_pedido: `${hoy}T10:30`, moneda: 'COP', valor_total: String(total),
      detalles: lineas,
      pagos: [{ fecha_pago: `${hoy}T00:00`, valor: String(total * 0.9), cuenta_bancaria: 'BANCOLOMBIA' }],
    });
    assert.equal(r.status, 201, JSON.stringify(r.cuerpo));
    const ordenes = (await A('GET', '/api/produccion')).cuerpo.filter((o) => o.id_pedido === r.cuerpo.id_pedido).sort((a, b) => a.id_orden_produccion - b.id_orden_produccion);
    return { id: r.cuerpo.id_pedido, total, ordenes };
  };
  return { e1, e2, lineaOro, lineaArena, pedido };
}

const estadoDe = async (id) => (await A('GET', `/api/pedidos/${id}`)).cuerpo;
const estOrden = (id, estado, extra = {}) => A('PATCH', `/api/produccion/${id}/estado`, { estado, ...extra });

// Cierra el ciclo: el pedido LISTO no se entrega con saldo; al abonar el 10 % ya se entrega.
async function entregarComoCorresponde(id, total) {
  assert.equal((await estadoDe(id)).estado, 'LISTO');
  const sinPagar = await A('PATCH', `/api/pedidos/${id}/estado`, { estado: 'ENTREGADO' });
  assert.equal(sinPagar.status, 409);
  assert.match(JSON.stringify(sinPagar.cuerpo), /10 %/);
  assert.equal((await A('POST', '/api/abonos', { id_pedido: id, fecha_abono: `${hoy}T00:00`, valor: String(total * 0.1), cuenta_bancaria: 'BANCOLOMBIA' })).status, 201);
  assert.equal((await estadoDe(id)).saldo_pendiente, 0);
  const ok = await A('PATCH', `/api/pedidos/${id}/estado`, { estado: 'ENTREGADO' });
  assert.equal(ok.status, 200, JSON.stringify(ok.cuerpo));
  assert.equal(ok.cuerpo.estado, 'ENTREGADO');
}

test('un pedido de UN producto: producción -> LISTO -> abono del 10 % -> ENTREGADO', async () => {
  const { e1, lineaOro, pedido } = await preparar();
  const p = await pedido([lineaOro]);
  assert.equal(p.ordenes.length, 1);
  assert.equal((await estOrden(p.ordenes[0].id_orden_produccion, 'EN_PROCESO', { id_empleado: e1 })).status, 200);
  assert.equal((await estadoDe(p.id)).estado, 'EN_PRODUCCION');
  assert.equal((await estOrden(p.ordenes[0].id_orden_produccion, 'FINALIZADA')).status, 200);
  await entregarComoCorresponde(p.id, p.total);
});

test('un pedido de DOS productos se comporta igual: en paralelo con dos empleados', async () => {
  const { e1, e2, lineaOro, lineaArena, pedido } = await preparar();
  const p = await pedido([lineaOro, lineaArena]);
  assert.equal(p.ordenes.length, 2);
  const [o1, o2] = p.ordenes.map((o) => o.id_orden_produccion);
  assert.equal((await estOrden(o1, 'EN_PROCESO', { id_empleado: e1 })).status, 200);
  assert.equal((await estOrden(o2, 'EN_PROCESO', { id_empleado: e2 })).status, 200);
  assert.equal((await estOrden(o1, 'FINALIZADA')).status, 200);
  assert.equal((await estadoDe(p.id)).estado, 'EN_PRODUCCION'); // falta la segunda
  assert.equal((await estOrden(o2, 'FINALIZADA')).status, 200);
  await entregarComoCorresponde(p.id, p.total);
});

test('un pedido de DOS productos: el mismo empleado, uno después del otro', async () => {
  const { e1, lineaOro, lineaArena, pedido } = await preparar();
  const p = await pedido([lineaOro, lineaArena]);
  const [o1, o2] = p.ordenes.map((o) => o.id_orden_produccion);
  assert.equal((await estOrden(o1, 'EN_PROCESO', { id_empleado: e1 })).status, 200);
  assert.equal((await estOrden(o2, 'EN_PROCESO', { id_empleado: e1 })).status, 409); // ocupado hasta que termine la primera
  assert.equal((await estOrden(o1, 'FINALIZADA')).status, 200);
  assert.equal((await estOrden(o2, 'EN_PROCESO', { id_empleado: e1 })).status, 200); // ya quedó libre
  assert.equal((await estOrden(o2, 'FINALIZADA')).status, 200);
  await entregarComoCorresponde(p.id, p.total);
});

test('un pedido de DOS productos: se pueden iniciar y finalizar en cualquier orden', async () => {
  const { e1, e2, lineaOro, lineaArena, pedido } = await preparar();
  const p = await pedido([lineaOro, lineaArena]);
  const [o1, o2] = p.ordenes.map((o) => o.id_orden_produccion);
  assert.equal((await estOrden(o2, 'EN_PROCESO', { id_empleado: e1 })).status, 200);
  assert.equal((await estOrden(o2, 'FINALIZADA')).status, 200);
  assert.equal((await estadoDe(p.id)).estado, 'EN_PRODUCCION');
  assert.equal((await estOrden(o1, 'EN_PROCESO', { id_empleado: e2 })).status, 200);
  assert.equal((await estOrden(o1, 'FINALIZADA')).status, 200);
  await entregarComoCorresponde(p.id, p.total);
});

test('un pedido de DOS productos con una producción anulada: la otra al finalizar deja el pedido LISTO', async () => {
  const { e1, lineaOro, lineaArena, pedido } = await preparar();
  const p = await pedido([lineaOro, lineaArena]);
  const [o1, o2] = p.ordenes.map((o) => o.id_orden_produccion);
  assert.equal((await estOrden(o2, 'ANULADA', { motivo: 'Ya no se necesita' })).status, 200);
  assert.equal((await estOrden(o1, 'EN_PROCESO', { id_empleado: e1 })).status, 200);
  assert.equal((await estOrden(o1, 'FINALIZADA')).status, 200);
  assert.equal((await estadoDe(p.id)).estado, 'LISTO');
});
