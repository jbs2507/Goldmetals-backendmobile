const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarServidor } = require('./helpers');

let s;
let admin;
let contador;
test.before(async () => {
  s = await iniciarServidor();
  admin = await s.loginAdmin();
  contador = await s.loginComo({ correo: 'contador@mmmetalsgold.com', contrasena: 'Contador12345' });
});
test.after(() => s.cerrar());

const A = (metodo, ruta, cuerpo) => s.api(metodo, ruta, { token: admin, cuerpo });
const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
const unico = String(Date.now()).slice(-7);

const subirPdf = (query, texto) =>
  fetch(`${s.base}/api/documentos?${query}`, { method: 'POST', headers: { 'Content-Type': 'application/pdf', Authorization: `Bearer ${admin}` }, body: Buffer.from(`%PDF-1.4 ${texto}`) });
const bytesDe = async (id) => Buffer.from(await (await fetch(`${s.base}/api/documentos/${id}/archivo`, { headers: { Authorization: `Bearer ${admin}` } })).arrayBuffer()).toString('latin1');

test('compras: los documentos del mismo proveedor se traen de la compra anterior, de otro proveedor no', async () => {
  const acopio = (await A('GET', '/api/catalogos/acopios')).cuerpo.find((a) => a.estado === 'ACTIVO');
  const crearProveedor = async (nombre, doc) => (await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: nombre, tipo_documento: 'CC', numero_documento: doc })).cuerpo.id_proveedor;
  const p1 = await crearProveedor(`Proveedor Reutiliza ${unico}`, `${unico}1`);
  const p2 = await crearProveedor(`Otro Proveedor ${unico}`, `${unico}2`);
  const compra = async (idProveedor) => {
    const r = await A('POST', '/api/compras', { fecha_compra: hoy, id_proveedor: idProveedor, id_acopio: acopio.id_acopio, moneda: 'COP', detalles: [{ peso: '5', ley: '90', precio_unitario: '1000' }] });
    assert.equal(r.status, 201, JSON.stringify(r.cuerpo));
    return r.cuerpo.id_compra;
  };

  const c1 = await compra(p1);
  const cOtro = await compra(p2);
  assert.equal((await subirPdf(`compra=${c1}&tipo=CERTIFICADO_ORIGEN&nombre=origen.pdf`, 'certificado A')).status, 201);
  assert.equal((await subirPdf(`compra=${c1}&tipo=FACTURA&nombre=factura1.pdf`, 'factura 1')).status, 201);
  assert.equal((await subirPdf(`compra=${cOtro}&tipo=CERTIFICADO_ORIGEN&nombre=otro.pdf`, 'certificado de otro')).status, 201);

  // Lo reutilizable del proveedor 1: solo lo que cargó él.
  const r1 = await A('GET', `/api/documentos/reutilizables?dueno=compra&contraparte=${p1}`);
  assert.equal(r1.status, 200);
  assert.deepEqual(r1.cuerpo.map((d) => d.tipo).sort(), ['CERTIFICADO_ORIGEN', 'FACTURA']);
  const origen = r1.cuerpo.find((d) => d.tipo === 'CERTIFICADO_ORIGEN');
  assert.equal(origen.nombre_archivo, 'origen.pdf');
  assert.deepEqual((await A('GET', `/api/documentos/reutilizables?dueno=compra&contraparte=${await crearProveedor(`Sin Compras ${unico}`, `${unico}3`)}`)).cuerpo, []);

  // Una compra nueva del mismo proveedor trae el certificado: queda una copia propia con el mismo contenido.
  const c2 = await compra(p1);
  const copia = await A('POST', '/api/documentos/copiar', { desde: origen.id_documento, dueno: 'compra', id: c2 });
  assert.equal(copia.status, 201);
  assert.equal(copia.cuerpo.tipo, 'CERTIFICADO_ORIGEN');
  assert.equal(copia.cuerpo.nombre_archivo, 'origen.pdf');
  assert.notEqual(copia.cuerpo.id_documento, origen.id_documento);
  assert.equal(await bytesDe(copia.cuerpo.id_documento), await bytesDe(origen.id_documento));
  assert.equal((await A('GET', `/api/documentos?compra=${c2}`)).cuerpo.length, 1);
  assert.equal((await A('GET', `/api/documentos?compra=${c1}`)).cuerpo.length, 2); // la compra anterior conserva los suyos

  // Con otro proveedor no se puede traer.
  const rechazo = await A('POST', '/api/documentos/copiar', { desde: origen.id_documento, dueno: 'compra', id: cOtro });
  assert.equal(rechazo.status, 400);
  assert.match(JSON.stringify(rechazo.cuerpo), /mismo proveedor/);
  // Datos inválidos y permisos.
  assert.equal((await A('POST', '/api/documentos/copiar', { desde: 999999, dueno: 'compra', id: c2 })).status, 404);
  assert.equal((await A('POST', '/api/documentos/copiar', { desde: origen.id_documento, dueno: 'proveedor', id: p1 })).status, 400);
  assert.equal((await A('GET', `/api/documentos/reutilizables?dueno=pedido&contraparte=${p1}`)).status, 400);
  assert.equal((await s.api('POST', '/api/documentos/copiar', { token: contador, cuerpo: { desde: origen.id_documento, dueno: 'compra', id: c2 } })).status, 403);
});

test('ventas: los documentos del mismo cliente se traen de la venta anterior', async () => {
  const acopio = (await A('GET', '/api/catalogos/acopios')).cuerpo.find((a) => a.estado === 'ACTIVO');
  const pr = await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: `Proveedor Venta Doc ${unico}`, tipo_documento: 'CC', numero_documento: `${unico}4` });
  const crearCliente = async (n, doc) => (await A('POST', '/api/clientes', { tipo_cliente: 'NATURAL', nombre: n, tipo_documento: 'CC', numero_documento: doc, pais: 'Colombia', telefono: '3001112233', correo: `v${doc}@cliente.com` })).cuerpo.id_cliente;
  const cl1 = await crearCliente(`Cliente Doc ${unico}`, `${unico}5`);
  const cl2 = await crearCliente(`Cliente Otro ${unico}`, `${unico}6`);
  const co = await A('POST', '/api/compras', { fecha_compra: hoy, id_proveedor: pr.cuerpo.id_proveedor, id_acopio: acopio.id_acopio, moneda: 'COP', detalles: [{ peso: '50', ley: '90', precio_unitario: '1000' }] });
  const venta = async (idCliente) => {
    const r = await A('POST', '/api/ventas', {
      id_cliente: idCliente, id_acopio: acopio.id_acopio, cantidad: '5', precio_unitario: '300000', moneda: 'COP', fecha_venta: hoy,
      pais_destino: 'Estados Unidos', direccion_puerto: 'Puerto de Miami', contacto_entrega_nombre: 'John Smith', contacto_entrega_telefono: '3105556677',
      encargado_transporte: 'Carlos Perez', placa_vehiculo: 'ABC123',
    });
    assert.equal(r.status, 201, JSON.stringify(r.cuerpo));
    return r.cuerpo.id_venta;
  };
  const v1 = await venta(cl1);
  const vOtro = await venta(cl2);
  assert.equal((await subirPdf(`venta=${v1}&tipo=RESULTADO_LABORATORIO&nombre=lab.pdf`, 'laboratorio')).status, 201);

  const r = await A('GET', `/api/documentos/reutilizables?dueno=venta&contraparte=${cl1}`);
  assert.deepEqual(r.cuerpo.map((d) => d.tipo), ['RESULTADO_LABORATORIO']);
  const v2 = await venta(cl1);
  assert.equal((await A('POST', '/api/documentos/copiar', { desde: r.cuerpo[0].id_documento, dueno: 'venta', id: v2 })).status, 201);
  assert.equal((await A('GET', `/api/documentos?venta=${v2}`)).cuerpo[0].nombre_archivo, 'lab.pdf');
  assert.equal((await A('POST', '/api/documentos/copiar', { desde: r.cuerpo[0].id_documento, dueno: 'venta', id: vOtro })).status, 400);
});
