const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarServidor } = require('./helpers');
const VerificacionCodigo = require('../src/models/VerificacionCodigo');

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

// ---------- Catálogos ----------
test('catálogo de tipos de documento: completo y filtrable por tipo de persona', async () => {
  const todos = await A('GET', '/api/catalogos/tipos-identificacion');
  assert.equal(todos.status, 200);
  assert.equal(todos.cuerpo.length, 8);
  const juridica = await A('GET', '/api/catalogos/tipos-identificacion?persona=JURIDICA');
  assert.deepEqual(juridica.cuerpo.map((t) => t.codigo), ['NIT', 'EXTRANJERO']);
});

test('los módulos exigen sesión', async () => {
  for (const ruta of ['proveedores', 'clientes', 'empleados', 'insumos', 'compras', 'ventas', 'catalogos/tipos-identificacion', 'dashboard/resumen']) {
    const r = await s.api('GET', `/api/${ruta}`);
    assert.equal(r.status, 401, ruta);
  }
});

// ---------- Proveedores ----------
test('proveedores: crear, consultar, editar, estado y eliminar', async () => {
  const c = await A('POST', '/api/proveedores', {
    tipo_proveedor: 'JURIDICA', razon_social: 'Minera El Dorado S.A.S.', tipo_documento: 'NIT', numero_documento: '900123456-7',
  });
  assert.equal(c.status, 201);
  assert.equal(c.cuerpo.tipo_documento, 'NIT');
  assert.equal(c.cuerpo.estado, 'ACTIVO');
  const id = c.cuerpo.id_proveedor;

  assert.equal((await A('GET', `/api/proveedores/${id}`)).cuerpo.razon_social, 'Minera El Dorado S.A.S.');

  const e = await A('PUT', `/api/proveedores/${id}`, { razon_social: 'Minera El Dorado Ltda.' });
  assert.equal(e.status, 200);
  assert.equal(e.cuerpo.razon_social, 'Minera El Dorado Ltda.');
  assert.equal(e.cuerpo.numero_documento, '900123456-7'); // lo que no se envía se conserva

  const est = await A('PATCH', `/api/proveedores/${id}/estado`);
  assert.equal(est.cuerpo.estado, 'INACTIVO');

  assert.equal((await A('DELETE', `/api/proveedores/${id}`)).status, 204);
  assert.equal((await A('GET', `/api/proveedores/${id}`)).status, 404);
});

test('proveedores: el documento depende del tipo de persona y no se repite', async () => {
  const mal = await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: 'Juan Pérez', tipo_documento: 'NIT', numero_documento: '123456789' });
  assert.equal(mal.status, 400);
  assert.ok(mal.cuerpo.error.detalles.some((d) => d.campo === 'tipo_documento'));

  const sinTipo = await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: 'Juan Pérez', numero_documento: '123456789' });
  assert.equal(sinTipo.status, 400);

  const ok = await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: 'Juan Pérez', tipo_documento: 'CC', numero_documento: '1037000111' });
  assert.equal(ok.status, 201);
  const repetido = await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: 'Otro Juan', tipo_documento: 'CC', numero_documento: '1037000111' });
  assert.equal(repetido.status, 409);

  const sinDocumento = await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: 'Mario Gómez' });
  assert.equal(sinDocumento.status, 201); // en proveedores el documento es opcional
});

test('proveedores: guardan los mismos datos que un cliente (contacto, país y representante)', async () => {
  const c = await A('POST', '/api/proveedores', {
    tipo_proveedor: 'JURIDICA', razon_social: 'Minas del Sur S.A.S.', tipo_documento: 'NIT', numero_documento: '901222333-4',
    pais: 'Colombia', ciudad: 'Medellín', direccion: 'Calle 10 # 20-30', telefono: '3001234567', correo: 'contacto@minasdelsur.co',
    representante_nombre: 'Ana Gómez', representante_correo: 'ana@minasdelsur.co', representante_documento: '43123456',
  });
  assert.equal(c.status, 201);
  assert.equal(c.cuerpo.pais, 'Colombia');
  assert.equal(c.cuerpo.telefono, '3001234567');
  assert.equal(c.cuerpo.representante_nombre, 'Ana Gómez');

  // Formatos inválidos
  const mal = await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: 'Pedro Ruiz', tipo_documento: 'CC', numero_documento: '1037555666', correo: 'no-es-correo', telefono: '12' });
  assert.equal(mal.status, 400);
  assert.ok(mal.cuerpo.error.detalles.some((d) => d.campo === 'correo'));
  assert.ok(mal.cuerpo.error.detalles.some((d) => d.campo === 'telefono'));

  // El representante solo aplica a personas jurídicas
  const nat = await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: 'Pedro Ruiz', tipo_documento: 'CC', numero_documento: '1037555666', representante_nombre: 'Alguien' });
  assert.equal(nat.status, 400);
  assert.ok(nat.cuerpo.error.detalles.some((d) => d.campo === 'representante_nombre'));

  assert.equal((await A('DELETE', `/api/proveedores/${c.cuerpo.id_proveedor}`)).status, 204);
});

test('proveedores: listar con búsqueda (sin tildes), filtros y resumen', async () => {
  const buscar = await A('GET', '/api/proveedores?buscar=PEREZ');
  assert.ok(buscar.cuerpo.some((p) => p.razon_social === 'Juan Pérez'));
  const filtro = await A('GET', '/api/proveedores?tipo_proveedor=natural&estado=ACTIVO');
  assert.ok(filtro.cuerpo.length >= 2 && filtro.cuerpo.every((p) => p.tipo_proveedor === 'NATURAL'));
  assert.equal((await A('GET', '/api/proveedores?estado=XX')).status, 400);
  const r = await A('GET', '/api/proveedores/resumen'); // no debe confundirse con un :id
  assert.equal(r.status, 200);
  assert.equal(r.cuerpo.total, r.cuerpo.activos + r.cuerpo.inactivos);
  assert.ok(r.cuerpo.por_tipo_proveedor.NATURAL >= 2);
});

test('proveedores: el Contador consulta y descarga, pero no crea', async () => {
  assert.equal((await s.api('GET', '/api/proveedores', { token: contador })).status, 200);
  assert.equal((await s.api('POST', '/api/proveedores', { token: contador, cuerpo: { tipo_proveedor: 'NATURAL', razon_social: 'X Y Z' } })).status, 403);
  assert.equal((await s.api('DELETE', '/api/proveedores/1', { token: contador })).status, 403);
  const csv = await fetch(`${s.base}/api/proveedores/exportar`, { headers: { Authorization: `Bearer ${contador}` } });
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  assert.match(csv.headers.get('content-disposition'), /proveedores_\d{4}-\d{2}-\d{2}\.csv/);
  assert.match(await csv.text(), /Razón social/);
});

// ---------- Clientes ----------
test('clientes: persona jurídica con representante; natural no puede tener representante', async () => {
  const base = { nombre: 'Joyería Aurum S.A.', tipo_documento: 'NIT', numero_documento: '800555111-2', pais: 'Colombia', telefono: '3001112233', correo: 'Ventas@Aurum.com' };
  const j = await A('POST', '/api/clientes', { ...base, tipo_cliente: 'JURIDICA', representante_nombre: 'Laura Mejía', representante_correo: 'laura@aurum.com' });
  assert.equal(j.status, 201);
  assert.equal(j.cuerpo.correo, 'ventas@aurum.com'); // el correo se guarda en minúscula
  assert.equal(j.cuerpo.tipo_documento_nombre, 'NIT');

  const n = await A('POST', '/api/clientes', { tipo_cliente: 'NATURAL', nombre: 'Pedro Ruiz', tipo_documento: 'CC', numero_documento: '71000222', pais: 'Colombia', telefono: '3002223344', correo: 'pedro@correo.com', representante_nombre: 'Alguien' });
  assert.equal(n.status, 400);
  assert.ok(n.cuerpo.error.detalles.some((d) => d.campo === 'representante_nombre'));
});

test('clientes: campos obligatorios y documento repetido', async () => {
  const vacio = await A('POST', '/api/clientes', { tipo_cliente: 'NATURAL', nombre: 'Ana Gil' });
  assert.equal(vacio.status, 400);
  const campos = vacio.cuerpo.error.detalles.map((d) => d.campo);
  for (const c of ['tipo_documento', 'numero_documento', 'pais', 'telefono', 'correo']) assert.ok(campos.includes(c), c);

  const base = { tipo_cliente: 'NATURAL', nombre: 'Ana Gil', tipo_documento: 'CC', numero_documento: '43000111', pais: 'Colombia', telefono: '3004445566', correo: 'ana@correo.com' };
  assert.equal((await A('POST', '/api/clientes', base)).status, 201);
  assert.equal((await A('POST', '/api/clientes', { ...base, nombre: 'Ana Gil 2' })).status, 409);
});

test('clientes: editar y resumen por tipo', async () => {
  const lista = (await A('GET', '/api/clientes?buscar=aurum')).cuerpo;
  assert.equal(lista.length, 1);
  const e = await A('PUT', `/api/clientes/${lista[0].id_cliente}`, { telefono: '3109998877' });
  assert.equal(e.status, 200);
  assert.equal(e.cuerpo.telefono, '3109998877');
  assert.equal(e.cuerpo.representante_nombre, 'Laura Mejía');
  const r = await A('GET', '/api/clientes/resumen');
  assert.equal(r.cuerpo.por_tipo_cliente.JURIDICA, 1);
  assert.equal((await A('PUT', `/api/clientes/${lista[0].id_cliente}`, {})).status, 400);
});

// ---------- Documentos (PDF de proveedores y clientes) ----------
test('documentos: subir un PDF, reemplazarlo, verlo, validarlo y quitarlo', async () => {
  const pr = await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: 'Proveedor Documentos', tipo_documento: 'CC', numero_documento: '55001122' });
  assert.equal(pr.status, 201);
  const id = pr.cuerpo.id_proveedor;
  const subir = (tipo, cuerpo, { tipoContenido = 'application/pdf', token = admin } = {}) =>
    fetch(`${s.base}/api/documentos?proveedor=${id}&tipo=${tipo}&nombre=${tipo}.pdf`, {
      method: 'POST',
      headers: { 'Content-Type': tipoContenido, Authorization: `Bearer ${token}` },
      body: cuerpo,
    });
  const ver = (docId, query = '', token = admin) => fetch(`${s.base}/api/documentos/${docId}/archivo${query}`, { headers: { Authorization: `Bearer ${token}` } });

  const creado = await subir('RUT', Buffer.from('%PDF-1.4 primero'));
  assert.equal(creado.status, 201);
  const doc1 = await creado.json();
  assert.equal(doc1.tipo, 'RUT');

  // Validaciones: no es PDF, el tipo no es de un proveedor, sin permiso.
  assert.equal((await subir('RUT', Buffer.from('hola mundo'))).status, 400);
  assert.equal((await subir('CONTRATO', Buffer.from('%PDF-1.4 x'))).status, 400);
  assert.equal((await subir('RUT', Buffer.from('%PDF-1.4 x'), { token: contador })).status, 403);

  // Se ve igual que se subió; el proveedor trae sus documentos en el listado.
  const archivo = await ver(doc1.id_documento);
  assert.equal(archivo.status, 200);
  assert.equal(Buffer.from(await archivo.arrayBuffer()).toString(), '%PDF-1.4 primero');
  const lista = await A('GET', '/api/proveedores');
  assert.equal(lista.cuerpo.find((p) => p.id_proveedor === id).documentos.length, 1);

  // Quien solo puede ver y descargar (contador) lo ve y lo descarga, pero no lo cambia.
  assert.equal((await ver(doc1.id_documento, '', contador)).status, 200);
  assert.equal((await ver(doc1.id_documento, '?descargar=1', contador)).status, 200);

  // Subir otro del mismo tipo lo reemplaza: el anterior deja de verse.
  const doc2 = await (await subir('RUT', Buffer.from('%PDF-1.4 segundo'))).json();
  assert.equal((await ver(doc1.id_documento)).status, 404);
  assert.equal((await ver(doc2.id_documento)).status, 200);
  assert.equal((await A('GET', `/api/documentos?proveedor=${id}`)).cuerpo.length, 1);

  // Quitar el documento, y que eliminar el proveedor no se enrede con sus documentos.
  assert.equal((await A('DELETE', `/api/documentos/${doc2.id_documento}`)).status, 204);
  assert.equal((await ver(doc2.id_documento)).status, 404);
  await subir('RUCOM', Buffer.from('%PDF-1.4 rucom'));
  assert.equal((await A('DELETE', `/api/proveedores/${id}`)).status, 204);
});

// ---------- Compras ----------
test('compras: registrar, aprobar, anular (con motivo) y sus documentos', async () => {
  const pr = await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: 'Proveedor de Compras', tipo_documento: 'CC', numero_documento: '66002211' });
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  const cuerpo = {
    fecha_compra: hoy, id_proveedor: pr.cuerpo.id_proveedor, id_acopio: 1, moneda: 'COP',
    detalles: [{ peso: '10.5', ley: '90', precio_unitario: '1000', valor_regalias: '500' }],
  };

  // Acopios para el formulario; cualquiera con sesión los ve.
  const acopios = await A('GET', '/api/catalogos/acopios');
  assert.equal(acopios.status, 200);
  assert.ok(acopios.cuerpo.length >= 1);

  const c = await A('POST', '/api/compras', cuerpo);
  assert.equal(c.status, 201);
  assert.equal(c.cuerpo.estado, 'APROBADA'); // nace aprobada
  assert.equal(c.cuerpo.valor_total, 11000); // 10.5 × 1000 + 500
  assert.equal(c.cuerpo.proveedor, 'Proveedor de Compras');
  const id = c.cuerpo.id_compra;

  // Validaciones y permisos.
  assert.equal((await A('POST', '/api/compras', { ...cuerpo, moneda: 'USD' })).status, 400); // falta la tasa de cambio
  assert.equal((await A('POST', '/api/compras', { ...cuerpo, detalles: [{ peso: '0' }] })).status, 400);
  assert.equal((await A('POST', '/api/compras', { ...cuerpo, id_proveedor: 99999 })).status, 400);
  assert.equal((await s.api('POST', '/api/compras', { token: contador, cuerpo })).status, 403);

  // Ya nace aprobada (su historial lo dice) y no se puede devolver a REGISTRADA; anular exige el motivo; una anulada ya no se toca.
  assert.deepEqual(c.cuerpo.historial.map((h) => h.estado), ['APROBADA']);
  assert.equal((await A('POST', '/api/compras', { ...cuerpo, estado: 'REGISTRADA' })).status, 400);
  assert.equal((await A('PATCH', `/api/compras/${id}/estado`, { estado: 'REGISTRADA' })).status, 400);
  assert.equal((await A('PATCH', `/api/compras/${id}/estado`, { estado: 'ANULADA' })).status, 400);
  const an = await A('PATCH', `/api/compras/${id}/estado`, { estado: 'ANULADA', motivo: 'Compra duplicada' });
  assert.equal(an.status, 200);
  assert.equal(an.cuerpo.motivo_anulacion, 'Compra duplicada');
  assert.equal((await A('PUT', `/api/compras/${id}`, cuerpo)).status, 409);
  assert.equal((await A('DELETE', `/api/compras/${id}`)).status, 404); // no hay forma de eliminarla

  // Documentos de la compra: tipo de compra sí, tipo de proveedor no.
  const subir = (tipo) => fetch(`${s.base}/api/documentos?compra=${id}&tipo=${tipo}&nombre=${tipo}.pdf`, {
    method: 'POST', headers: { 'Content-Type': 'application/pdf', Authorization: `Bearer ${admin}` }, body: Buffer.from('%PDF-1.4 compra'),
  });
  assert.equal((await subir('FACTURA')).status, 201);
  assert.equal((await subir('RUT')).status, 400);
  const lista = await A('GET', '/api/compras');
  assert.equal(lista.cuerpo.find((x) => x.id_compra === id).documentos.length, 1);
});

// ---------- Inventario ----------
test('inventario: una compra aprobada suma oro; anularla lo deja ANULADO', async () => {
  const pr = await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: 'Proveedor Inventario', tipo_documento: 'CC', numero_documento: '77003344' });
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  const c = await A('POST', '/api/compras', {
    fecha_compra: hoy, id_proveedor: pr.cuerpo.id_proveedor, id_acopio: 1, moneda: 'COP',
    detalles: [{ peso: '25.5', ley: '88', precio_unitario: '1000' }],
  });
  assert.equal(c.status, 201);
  const id = c.cuerpo.id_compra;
  const delaCompra = async () => (await A('GET', '/api/inventario')).cuerpo.filter((m) => m.id_compra === id);

  // Apenas se crea la compra, el oro ya está en el inventario (Insumos), sin aprobar nada.
  assert.equal((await delaCompra()).length, 1);
  const [entrada] = await delaCompra();
  assert.equal(entrada.sentido, 'ENTRADA');
  assert.equal(entrada.nombre, 'Oro');
  assert.equal(entrada.cantidad, 25.5);
  assert.equal(entrada.estado, 'VIGENTE');

  assert.equal((await A('PATCH', `/api/compras/${id}/estado`, { estado: 'ANULADA', motivo: 'Error de digitación' })).status, 200);
  const [anulada] = await delaCompra();
  assert.equal(anulada.estado, 'ANULADO');
  assert.equal(anulada.motivo_anulacion, 'Error de digitación');
  assert.equal((await A('POST', '/api/inventario', {})).status, 404); // solo lectura
});

// ---------- Materiales polimetálicos (entrada manual) ----------
test('materiales: minas y acopios nuevos, ingreso manual en g/t, edición y anulación', async () => {
  // Agregar una mina y un acopio desde el formulario (exige poder crear insumos).
  const mina = await A('POST', '/api/catalogos/minas', { nombre: 'Mina de Prueba' });
  assert.equal(mina.status, 201);
  assert.equal((await A('POST', '/api/catalogos/minas', { nombre: 'mina de prueba' })).status, 409);
  const acopio = await A('POST', '/api/catalogos/acopios', { id_mina: mina.cuerpo.id_mina, nombre: 'Acopio de Prueba' });
  assert.equal(acopio.status, 201);
  const minas = await A('GET', '/api/catalogos/minas');
  assert.equal(minas.cuerpo.find((m) => m.id_mina === mina.cuerpo.id_mina).acopios.length, 1);

  const cuerpo = { nombre: 'Arena polimetalica', cantidad: '250.5', id_mina: mina.cuerpo.id_mina, id_acopio: acopio.cuerpo.id_acopio, fecha_ingreso: '2026-10-01' };
  const c = await A('POST', '/api/inventario/materiales', cuerpo);
  assert.equal(c.status, 201);
  assert.equal(c.cuerpo.tipo_insumo, 'POLIMETALICO');
  assert.equal(c.cuerpo.unidad_medida, 'g/t');
  assert.equal(c.cuerpo.manual, true);
  const id = c.cuerpo.id_movimiento;

  // Validaciones: cantidad, fecha futura, acopio de otra mina, sin permiso.
  assert.equal((await A('POST', '/api/inventario/materiales', { ...cuerpo, cantidad: '0' })).status, 400);
  assert.equal((await A('POST', '/api/inventario/materiales', { ...cuerpo, fecha_ingreso: '2999-01-01' })).status, 400);
  assert.equal((await A('POST', '/api/inventario/materiales', { ...cuerpo, id_mina: 1 })).status, 400);
  assert.equal((await s.api('POST', '/api/inventario/materiales', { token: contador, cuerpo })).status, 403);

  // Editar y anular (el motivo es obligatorio); un ingreso anulado ya no se toca.
  const ed = await A('PUT', `/api/inventario/materiales/${id}`, { ...cuerpo, cantidad: '300' });
  assert.equal(ed.status, 200);
  assert.equal(ed.cuerpo.cantidad, 300);
  assert.equal((await A('PATCH', `/api/inventario/${id}/anular`, { motivo: 'no' })).status, 400);
  const an = await A('PATCH', `/api/inventario/${id}/anular`, { motivo: 'Ingreso duplicado' });
  assert.equal(an.status, 200);
  assert.equal(an.cuerpo.estado, 'ANULADO');
  assert.equal((await A('PUT', `/api/inventario/materiales/${id}`, cuerpo)).status, 409);
  assert.equal((await A('PATCH', `/api/inventario/${id}/anular`, { motivo: 'Otra vez más' })).status, 409);
});

// ---------- Ventas ----------
test('ventas: la venta directa de oro saca del inventario, no vende de más y al anular lo devuelve', async () => {
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  const pr = await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: 'Proveedor Ventas', tipo_documento: 'CC', numero_documento: '88004455' });
  const cl = await A('POST', '/api/clientes', { tipo_cliente: 'NATURAL', nombre: 'Cliente Ventas', tipo_documento: 'CC', numero_documento: '99005566', pais: 'Colombia', telefono: '3001112233', correo: 'ventas@cliente.com' });
  // 50 g de oro en el acopio 1 (compra aprobada).
  const compra = await A('POST', '/api/compras', { fecha_compra: hoy, id_proveedor: pr.cuerpo.id_proveedor, id_acopio: 1, moneda: 'COP', detalles: [{ peso: '50', ley: '90', precio_unitario: '1000' }] });

  const cuerpo = {
    id_cliente: cl.cuerpo.id_cliente, id_acopio: 1, cantidad: '30', precio_unitario: '300000', moneda: 'COP', fecha_venta: hoy,
    pais_destino: 'Estados Unidos', direccion_puerto: 'Puerto de Miami', contacto_entrega_nombre: 'John Smith', contacto_entrega_telefono: '3105556677',
    encargado_transporte: 'Carlos Perez', placa_vehiculo: 'ABC123',
  };
  const v = await A('POST', '/api/ventas', cuerpo);
  assert.equal(v.status, 201);
  assert.equal(v.cuerpo.estado, 'REGISTRADA');
  assert.equal(v.cuerpo.precio, 9000000); // 30 × 300000
  const id = v.cuerpo.id_venta;
  const salidas = async () => (await A('GET', '/api/inventario')).cuerpo.filter((m) => m.id_venta === id && m.estado === 'VIGENTE');
  assert.equal((await salidas()).length, 1);

  // Solo 20 g quedan: no se puede vender más. Validaciones y permisos.
  assert.equal((await A('POST', '/api/ventas', { ...cuerpo, cantidad: '25' })).status, 409);
  assert.equal((await A('POST', '/api/ventas', { ...cuerpo, moneda: 'USD' })).status, 400);
  assert.equal((await A('POST', '/api/ventas', { ...cuerpo, origen: 'PEDIDO' })).status, 400);
  assert.equal((await s.api('POST', '/api/ventas', { token: contador, cuerpo })).status, 403);

  // Despachar; anular exige el motivo; al anular el oro vuelve al inventario.
  assert.equal((await A('PATCH', `/api/ventas/${id}/estado`, { estado: 'DESPACHADA' })).status, 200);
  assert.equal((await A('PATCH', `/api/ventas/${id}/estado`, { estado: 'ANULADA' })).status, 400);
  const an = await A('PATCH', `/api/ventas/${id}/estado`, { estado: 'ANULADA', motivo: 'Cliente canceló' });
  assert.equal(an.status, 200);
  assert.equal(an.cuerpo.motivo_anulacion, 'Cliente canceló');
  assert.equal((await salidas()).length, 0);
  assert.equal((await A('PUT', `/api/ventas/${id}`, cuerpo)).status, 409); // anulada: ya no se edita
  assert.equal((await A('POST', '/api/ventas', { ...cuerpo, cantidad: '50' })).status, 201); // las existencias se recuperaron
  assert.equal((await A('DELETE', `/api/ventas/${id}`)).status, 404); // no se eliminan
});

// ---------- Empleados ----------
test('empleados: fechas válidas y reglas de estado', async () => {
  const base = { nombre_completo: 'Carlos Londoño', cargo: 'Operario', fecha_ingreso: '2026-01-15' };
  const c = await A('POST', '/api/empleados', base);
  assert.equal(c.status, 201);
  assert.equal(c.cuerpo.estado, 'ACTIVO');
  assert.equal(c.cuerpo.tipo_documento, null);
  const id = c.cuerpo.id_empleado;

  assert.equal((await A('POST', '/api/empleados', { ...base, fecha_ingreso: '2026-02-30' })).status, 400);
  assert.equal((await A('POST', '/api/empleados', { ...base, fecha_finalizacion: '2025-01-01', estado: 'INACTIVO' })).status, 400);
  assert.equal((await A('POST', '/api/empleados', { ...base, nombre_completo: 'Dos Fechas', fecha_finalizacion: '2026-06-01' })).status, 400); // activo con fecha de fin

  // Al ponerle fecha de finalización queda inactivo (desvinculado): el interruptor NO lo reactiva (409); se revincula quitando la fecha.
  const fin = await A('PUT', `/api/empleados/${id}`, { fecha_finalizacion: '2026-06-30' });
  assert.equal(fin.status, 200);
  assert.equal(fin.cuerpo.estado, 'INACTIVO');
  assert.equal((await A('PATCH', `/api/empleados/${id}/estado`, { estado: 'ACTIVO' })).status, 409);
  assert.equal((await A('PUT', `/api/empleados/${id}`, { estado: 'ACTIVO', fecha_finalizacion: null })).cuerpo.estado, 'ACTIVO');
  assert.equal((await A('GET', `/api/empleados/${id}`)).cuerpo.fecha_finalizacion, null);
});

test('empleados con acceso: crea su usuario, valida nombre/correo y se mantiene sincronizado', async () => {
  const form = {
    nombre_completo: 'Sofía Acceso', cargo: 'Contador', correo: 'sofia.acceso@mmmetalsgold.com', telefono: '',
    fecha_ingreso: '2026-10-20', con_acceso: true, contrasena: 'Sofia12345',
  };
  const c = await A('POST', '/api/empleados', form);
  assert.equal(c.status, 201);
  assert.equal(c.cuerpo.con_acceso, true);
  const id = c.cuerpo.id_empleado;

  // Su usuario existe en Usuarios, pero queda inactivo hasta que confirme su correo con el código que se le envía.
  assert.equal(c.cuerpo.correo_pendiente, true);
  const usuarios = await A('GET', '/api/usuarios');
  assert.ok(usuarios.cuerpo.some((u) => u.correo === form.correo && u.rol === 'Contador' && u.estado === 'INACTIVO' && u.correo_pendiente));
  assert.ok(!(await s.loginComo({ correo: form.correo, contrasena: form.contrasena })));
  const fila = await VerificacionCodigo.findOne({ correo: form.correo, estado: 'PENDIENTE' });
  assert.equal((await s.api('POST', '/api/auth/verificar-correo', { cuerpo: { correo: form.correo, codigo: fila.codigo_autorizacion, contrasena: form.contrasena } })).status, 200);
  // Ya confirmado, entra con la contraseña que puso el administrador.
  assert.ok(await s.loginComo({ correo: form.correo, contrasena: form.contrasena }));

  // Validaciones: mismo correo con otro nombre, mismo nombre con otro correo, cargo y contraseña.
  const otroNombre = await A('POST', '/api/empleados', { ...form, nombre_completo: 'Otra Persona' });
  assert.equal(otroNombre.status, 400);
  assert.equal(otroNombre.cuerpo.error.detalles[0].campo, 'correo');
  const otroCorreo = await A('POST', '/api/empleados', { ...form, correo: 'otro.correo@mmmetalsgold.com' });
  assert.equal(otroCorreo.status, 400);
  assert.equal(otroCorreo.cuerpo.error.detalles[0].campo, 'nombre_completo');
  assert.equal((await A('POST', '/api/empleados', { ...form, nombre_completo: 'Cargo Malo', correo: 'malo@mmmetalsgold.com', cargo: 'Operario' })).status, 400);
  assert.equal((await A('POST', '/api/empleados', { ...form, nombre_completo: 'Clave Corta', correo: 'corta@mmmetalsgold.com', contrasena: '123' })).status, 400);

  // Inactivar al empleado inactiva su usuario (ya no puede entrar).
  assert.equal((await A('PATCH', `/api/empleados/${id}/estado`, { estado: 'INACTIVO' })).status, 200);
  assert.ok(!(await s.loginComo({ correo: form.correo, contrasena: form.contrasena })));

  // Eliminar al empleado elimina su usuario.
  assert.equal((await A('DELETE', `/api/empleados/${id}`)).status, 204);
  const despues = await A('GET', '/api/usuarios');
  assert.ok(!despues.cuerpo.some((u) => u.correo === form.correo));
});

test('empleados: documento opcional pero completo y sin repetir', async () => {
  const base = { nombre_completo: 'Lucía Torres', fecha_ingreso: '2026-03-01' };
  assert.equal((await A('POST', '/api/empleados', { ...base, tipo_documento: 'CC' })).status, 400);
  assert.equal((await A('POST', '/api/empleados', { ...base, tipo_documento: 'CC', numero_documento: '98000111' })).status, 201);
  assert.equal((await A('POST', '/api/empleados', { ...base, nombre_completo: 'Otra Lucía', tipo_documento: 'CC', numero_documento: '98000111' })).status, 409);
});

test('empleados: los mismos envíos que hace la web (registrar, editar, inactivar, revincular, eliminar)', async () => {
  // El formulario manda los campos vacíos como texto vacío y la fecha de finalización como null.
  const form = {
    nombre_completo: 'Ana Gómez', tipo_documento: 'CC', numero_documento: '1037000111', telefono: '', cargo: 'Fundidora',
    direccion: '', correo: '', fecha_ingreso: '2026-10-20', fecha_finalizacion: null, estado: 'ACTIVO',
  };
  const c = await A('POST', '/api/empleados', form);
  assert.equal(c.status, 201);
  const id = c.cuerpo.id_empleado;
  assert.equal(c.cuerpo.fecha_ingreso, '2026-10-20'); // las fechas viajan como texto AAAA-MM-DD
  assert.equal(c.cuerpo.telefono, null);

  // Documento repetido: 409 (la web lo muestra junto al campo del documento).
  assert.equal((await A('POST', '/api/empleados', { ...form, nombre_completo: 'Otra Ana' })).status, 409);

  // Editar con el formulario completo.
  const ed = await A('PUT', `/api/empleados/${id}`, { ...form, cargo: 'Jefe de fundición', telefono: '3001234567' });
  assert.equal(ed.status, 200);
  assert.equal(ed.cuerpo.cargo, 'Jefe de fundición');

  // Interruptor: inactivar guarda la finalización (nunca antes del ingreso).
  const ina = await A('PUT', `/api/empleados/${id}`, { estado: 'INACTIVO', fecha_finalizacion: '2026-10-20' });
  assert.equal(ina.status, 200);
  assert.equal(ina.cuerpo.estado, 'INACTIVO');
  assert.equal(ina.cuerpo.fecha_finalizacion, '2026-10-20');

  // Revincular: vuelve a ACTIVO con nueva fecha de ingreso y sin finalización.
  const rev = await A('PUT', `/api/empleados/${id}`, { estado: 'ACTIVO', fecha_ingreso: '2026-10-25', fecha_finalizacion: null });
  assert.equal(rev.status, 200);
  assert.equal(rev.cuerpo.estado, 'ACTIVO');
  assert.equal(rev.cuerpo.fecha_ingreso, '2026-10-25');
  assert.equal(rev.cuerpo.fecha_finalizacion, null);

  // Desvinculado (con fecha de finalización): el interruptor no lo reactiva; solo revincular. Una ausencia temporal (sin fecha) sí se alterna libre.
  await A('PUT', `/api/empleados/${id}`, { estado: 'INACTIVO', fecha_finalizacion: '2026-10-28' });
  assert.equal((await A('PATCH', `/api/empleados/${id}/estado`, { estado: 'ACTIVO' })).status, 409);
  const act = await A('PUT', `/api/empleados/${id}`, { estado: 'ACTIVO', fecha_ingreso: '2026-10-29', fecha_finalizacion: null });
  assert.equal(act.cuerpo.estado, 'ACTIVO');
  assert.equal((await A('GET', `/api/empleados/${id}`)).cuerpo.fecha_finalizacion, null);
  assert.equal((await A('PATCH', `/api/empleados/${id}/estado`, { estado: 'INACTIVO' })).cuerpo.estado, 'INACTIVO'); // vacaciones: libre
  assert.equal((await A('PATCH', `/api/empleados/${id}/estado`, { estado: 'ACTIVO' })).cuerpo.estado, 'ACTIVO');

  // Sin permiso de eliminar no se puede; con permiso sí, y después ya no existe.
  assert.equal((await s.api('DELETE', `/api/empleados/${id}`, { token: contador })).status, 403);
  assert.equal((await A('DELETE', `/api/empleados/${id}`)).status, 204);
  assert.equal((await A('GET', `/api/empleados/${id}`)).status, 404);
});

// ---------- Insumos ----------
test('insumos: la unidad sale del tipo (oro en g, polimetálico en g/t)', async () => {
  // Otras pruebas (compras) ya pueden haber creado el insumo "Oro" automático: se cuenta desde donde estaba.
  const oroAntes = (await A('GET', '/api/insumos/resumen')).cuerpo.por_tipo_insumo.ORO || 0;
  const oro = await A('POST', '/api/insumos', { tipo_insumo: 'ORO', nombre: 'Oro en polvo' });
  assert.equal(oro.status, 201);
  assert.equal(oro.cuerpo.unidad_medida, 'g');
  const poli = await A('POST', '/api/insumos', { tipo_insumo: 'POLIMETALICO', nombre: 'Arena aurífera' });
  assert.equal(poli.cuerpo.unidad_medida, 'g/t');

  const mala = await A('POST', '/api/insumos', { tipo_insumo: 'ORO', nombre: 'Oro fino', unidad_medida: 'kg' });
  assert.equal(mala.status, 400);
  assert.equal((await A('POST', '/api/insumos', { tipo_insumo: 'ORO', nombre: 'OTRO', unidad_medida: 'g' })).status, 201);
  assert.equal((await A('POST', '/api/insumos', { tipo_insumo: 'ORO', nombre: 'oro EN polvo' })).status, 409); // sin importar mayúsculas
  assert.equal((await A('POST', '/api/insumos', { tipo_insumo: 'PLATA', nombre: 'Plata' })).status, 400);

  // Cambiar el tipo recalcula la unidad.
  const cambio = await A('PUT', `/api/insumos/${poli.cuerpo.id_insumo}`, { tipo_insumo: 'ORO' });
  assert.equal(cambio.cuerpo.unidad_medida, 'g');

  const r = await A('GET', '/api/insumos/resumen');
  assert.equal(r.cuerpo.por_tipo_insumo.ORO, oroAntes + 3);
});

// ---------- Dashboard ----------
test('dashboard: resumen de todos los módulos solo para quien ve estadísticas', async () => {
  const sinConteos = await A('GET', '/api/dashboard/resumen'); // el Dashboard no pide los conteos (ahorra 14 consultas)
  assert.equal(sinConteos.status, 200);
  assert.equal(sinConteos.cuerpo.usuarios, undefined);
  const r = await A('GET', '/api/dashboard/resumen?conteos=1');
  assert.equal(r.status, 200);
  assert.equal(r.cuerpo.usuarios.total, 3);
  assert.ok(r.cuerpo.clientes.total >= 2);
  assert.ok(r.cuerpo.insumos.oro.total >= 1);
  assert.equal((await s.api('GET', '/api/dashboard/resumen', { token: contador })).status, 403);
});

test('dashboard: ventas, compras y stock salen de la base y no cuentan lo anulado', async () => {
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  const antes = (await A('GET', '/api/dashboard/resumen')).cuerpo;
  assert.equal(antes.finanzas.moneda, 'COP');
  assert.equal(antes.finanzas.serie.length, 6);
  assert.equal(antes.finanzas.serie[5].mes, hoy.slice(0, 7));

  const pr = await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: 'Proveedor Dashboard', tipo_documento: 'CC', numero_documento: '88007711' });
  const cl = await A('POST', '/api/clientes', { tipo_cliente: 'NATURAL', nombre: 'Cliente Dashboard', tipo_documento: 'CC', numero_documento: '99007722', pais: 'Colombia', telefono: '3001112244', correo: 'dash@cliente.com' });
  const compra = await A('POST', '/api/compras', { fecha_compra: hoy, id_proveedor: pr.cuerpo.id_proveedor, id_acopio: 1, moneda: 'COP', detalles: [{ peso: '20', ley: '90', precio_unitario: '1000' }] });
  assert.equal(compra.status, 201);
  const venta = await A('POST', '/api/ventas', {
    id_cliente: cl.cuerpo.id_cliente, id_acopio: 1, cantidad: '10', precio_unitario: '100000', moneda: 'COP', fecha_venta: hoy,
    pais_destino: 'Estados Unidos', direccion_puerto: 'Puerto de Miami', contacto_entrega_nombre: 'John Smith', contacto_entrega_telefono: '3105556677',
  });
  assert.equal(venta.status, 201);

  const despues = (await A('GET', '/api/dashboard/resumen')).cuerpo;
  assert.equal(despues.finanzas.mes_actual.ventas - antes.finanzas.mes_actual.ventas, 1000000); // 10 g × 100000
  assert.equal(despues.finanzas.mes_actual.compras - antes.finanzas.mes_actual.compras, compra.cuerpo.valor_total);
  assert.equal(despues.stock.oro_g - antes.stock.oro_g, 10); // entran 20 g y salen 10 g
  assert.equal(typeof despues.stock.polimetalicos_gt, 'number');
  const oroAnio = despues.finanzas.distribucion.anio.find((d) => d.material === 'ORO_LINGOTE');
  assert.ok(oroAnio && oroAnio.porcentaje > 0 && oroAnio.porcentaje <= 100);

  // Anulada: deja de contar (y el stock se recupera).
  const an = await A('PATCH', `/api/ventas/${venta.cuerpo.id_venta}/estado`, { estado: 'ANULADA', motivo: 'Prueba del dashboard' });
  assert.equal(an.status, 200);
  const final = (await A('GET', '/api/dashboard/resumen')).cuerpo;
  assert.equal(final.finanzas.mes_actual.ventas, antes.finanzas.mes_actual.ventas);
  assert.equal(final.stock.oro_g - antes.stock.oro_g, 20);
});

test('pedidos y producción: la orden nace del pedido y al finalizar entra al inventario y deja el pedido LISTO', async () => {
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  const cl = await A('POST', '/api/clientes', { tipo_cliente: 'NATURAL', nombre: 'Cliente Pedido', tipo_documento: 'CC', numero_documento: '77001122', pais: 'Colombia', telefono: '3001112255', correo: 'pedido@cliente.com' });
  assert.equal(cl.status, 201);

  // Insumos: el oro (sale de una compra aprobada si todavía no existe) y una arena polimetálica (ingreso manual).
  let oro = (await A('GET', '/api/insumos')).cuerpo.find((i) => i.tipo_insumo === 'ORO' && i.estado === 'ACTIVO');
  if (!oro) {
    const pr = await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: 'Proveedor Pedido', tipo_documento: 'CC', numero_documento: '66007711' });
    const co = await A('POST', '/api/compras', { fecha_compra: hoy, id_proveedor: pr.cuerpo.id_proveedor, id_acopio: 1, moneda: 'COP', detalles: [{ peso: '100000', ley: '90', precio_unitario: '1000' }] });
    assert.equal(co.status, 201);
    oro = (await A('GET', '/api/insumos')).cuerpo.find((i) => i.tipo_insumo === 'ORO');
  }
  const acopio1 = (await A('GET', '/api/catalogos/acopios')).cuerpo.find((a) => a.id_acopio === 1);
  const mat = await A('POST', '/api/inventario/materiales', { nombre: 'Arena para pedido', cantidad: '10', id_mina: acopio1.id_mina, id_acopio: 1, fecha_ingreso: hoy });
  assert.equal(mat.status, 201);
  const catalogo = (await A('GET', '/api/catalogos/insumos')).cuerpo;
  const arena = catalogo.find((i) => i.nombre === 'Arena para pedido');
  assert.equal(arena.unidad_medida, 'g/t');
  assert.ok(catalogo.some((i) => i.tipo_insumo === 'ORO' && i.unidad_medida === 'g'));

  const cuerpo = {
    id_cliente: cl.cuerpo.id_cliente, id_acopio: 1, fecha_pedido: `${hoy}T10:30`, moneda: 'COP', valor_total: '2500000',
    detalles: [
      { id_insumo: oro.id_insumo, producto: 'Oro en lingote', detalle_producto: 'Lingote 99.9 %', cantidad: '20', precio_unitario: '100000' },
      { id_insumo: arena.id_insumo, producto: 'Metalpolietileno', detalle_producto: 'Arena molida', cantidad: '500', precio_unitario: '1000' },
    ],
    pagos: [{ fecha_pago: `${hoy}T00:00`, valor: '2250000', cuenta_bancaria: 'BANCOLOMBIA' }],
  };

  // Validaciones y permisos.
  assert.equal((await A('POST', '/api/pedidos', { ...cuerpo, fecha_pedido: '2999-01-01T10:00' })).status, 400); // futura: no se admite
  assert.equal((await A('POST', '/api/pedidos', { ...cuerpo, pagos: [] })).status, 400);
  assert.equal((await A('POST', '/api/pedidos', { ...cuerpo, pagos: [{ ...cuerpo.pagos[0], valor: '3000000' }] })).status, 400);
  assert.equal((await A('POST', '/api/pedidos', { ...cuerpo, detalles: [] })).status, 400);
  assert.equal((await A('POST', '/api/pedidos', { ...cuerpo, moneda: 'USD' })).status, 400); // falta la tasa
  assert.equal((await s.api('POST', '/api/pedidos', { token: contador, cuerpo })).status, 403);

  const ped = await A('POST', '/api/pedidos', cuerpo);
  assert.equal(ped.status, 201);
  const id = ped.cuerpo.id_pedido;
  assert.equal(ped.cuerpo.estado, 'ABIERTO');
  assert.equal(ped.cuerpo.valor_pagado, 2250000);
  assert.equal(ped.cuerpo.saldo_pendiente, 250000);
  assert.equal(ped.cuerpo.detalles.length, 2);
  assert.equal(ped.cuerpo.detalles[0].valor_total, 2000000);
  assert.equal(ped.cuerpo.detalles[1].unidad_medida, 'g/t');
  assert.equal(ped.cuerpo.fecha_pedido, `${hoy}T10:30`);
  assert.equal(ped.cuerpo.abonos[0].cuenta_bancaria, 'BANCOLOMBIA');
  assert.equal(ped.cuerpo.abonos[0].tipo_abono, 'INICIAL'); // el 90 % con que nace el pedido es el primer abono
  assert.match(ped.cuerpo.abonos[0].codigo, /^ABO-\d{3}$/);
  assert.equal((await s.api('GET', '/api/pedidos', { token: contador })).status, 200);

  // La producción se creó sola: una orden PENDIENTE por producto.
  const ordenes = (await A('GET', '/api/produccion')).cuerpo.filter((o) => o.id_pedido === id).sort((a, b) => a.id_orden_produccion - b.id_orden_produccion);
  assert.equal(ordenes.length, 2);
  assert.ok(ordenes.every((o) => o.estado === 'PENDIENTE'));
  assert.equal(ordenes[0].cantidad, 20);
  assert.equal(ordenes[0].unidad_medida, 'g');
  assert.equal(ordenes[0].cliente, 'Cliente Pedido');
  assert.deepEqual(ped.cuerpo.detalles.map((d) => d.id_orden_produccion), ordenes.map((o) => o.id_orden_produccion));

  // El Dashboard lista el pedido como vigente en la tarjeta de oro y en la de polimetálicos (piden lo pedido, listo lo producido).
  const vigentes = async () => (await A('GET', '/api/dashboard/resumen')).cuerpo.pedidos_vigentes;
  const enOro = (v) => v.oro.items.find((p) => p.id_pedido === id);
  const enPoli = (v) => v.polimetalicos.items.find((p) => p.id_pedido === id);
  let v = await vigentes();
  assert.deepEqual([enOro(v).piden, enOro(v).listo, enOro(v).cliente, enOro(v).estado], [20, 0, 'Cliente Pedido', 'ABIERTO']);
  assert.equal(enPoli(v).piden, 500);
  assert.equal(enOro(v).entrega, ped.cuerpo.fecha_entrega);

  // El pedido no se mueve a mano a EN_PRODUCCION / LISTO / ENTREGADO antes de tiempo.
  const estadoPedido = (estado, motivo) => A('PATCH', `/api/pedidos/${id}/estado`, { estado, motivo });
  assert.equal((await estadoPedido('EN_PRODUCCION')).status, 409);
  assert.equal((await estadoPedido('LISTO')).status, 409);
  assert.equal((await estadoPedido('ENTREGADO')).status, 409);

  const orden = (n, estado, extra = {}) => A('PATCH', `/api/produccion/${ordenes[n].id_orden_produccion}/estado`, { estado, ...extra });
  assert.equal((await orden(0, 'FINALIZADA')).status, 409); // primero hay que iniciarla
  assert.equal((await orden(0, 'PENDIENTE')).status, 400);
  assert.equal((await s.api('PATCH', `/api/produccion/${ordenes[0].id_orden_produccion}/estado`, { token: contador, cuerpo: { estado: 'EN_PROCESO' } })).status, 403);

  // Empleados que quedan a cargo de las producciones.
  const emp1 = (await A('POST', '/api/empleados', { nombre_completo: 'Operario Uno Producción', cargo: 'Operario', fecha_ingreso: '2026-01-15' })).cuerpo.id_empleado;

  // Iniciar exige el empleado encargado; el pedido pasa a EN_PRODUCCION.
  assert.equal((await orden(0, 'EN_PROCESO')).status, 400); // sin empleado
  assert.equal((await orden(0, 'EN_PROCESO', { id_empleado: 999999 })).status, 400); // no existe
  const ini0 = await orden(0, 'EN_PROCESO', { id_empleado: emp1 });
  assert.equal(ini0.cuerpo.estado, 'EN_PROCESO');
  assert.equal(ini0.cuerpo.id_empleado, emp1);
  assert.equal(ini0.cuerpo.empleado, 'Operario Uno Producción');
  assert.equal((await A('GET', `/api/pedidos/${id}`)).cuerpo.estado, 'EN_PRODUCCION');
  assert.equal((await orden(0, 'EN_PROCESO', { id_empleado: emp1 })).status, 409);

  // Un empleado a cargo de una producción en proceso no puede tomar otra al mismo tiempo.
  const ocupado = await orden(1, 'EN_PROCESO', { id_empleado: emp1 });
  assert.equal(ocupado.status, 409);
  assert.match(ocupado.cuerpo.error.mensaje || ocupado.cuerpo.error.message || JSON.stringify(ocupado.cuerpo), /ya está a cargo/);

  // Finalizar la primera: entra al inventario lo pedido (20 g; la cantidad la pone el sistema, no se acepta otra) y el pedido sigue en producción.
  assert.equal((await orden(0, 'FINALIZADA', { fecha_produccion: '2999-01-01' })).status, 400);
  const fin0 = await orden(0, 'FINALIZADA', { cantidad_producida: '18' });
  assert.equal(fin0.status, 200);
  assert.equal(fin0.cuerpo.estado, 'FINALIZADA');
  assert.equal(fin0.cuerpo.cantidad_producida, 20);
  assert.equal(fin0.cuerpo.registros.length, 1);
  assert.equal(fin0.cuerpo.registros[0].id_empleado, emp1); // el empleado que quedó a cargo
  assert.equal(fin0.cuerpo.fecha_finalizacion, hoy);
  const movsOrden = (await A('GET', '/api/inventario')).cuerpo.filter((m) => m.id_orden_produccion === ordenes[0].id_orden_produccion);
  // El oro comprado sale en el lingote producido: una salida de material libre (20 g) y la entrada del producto.
  assert.deepEqual(movsOrden.map((m) => m.tipo_movimiento).sort(), ['AJUSTE_SALIDA', 'ENTRADA_PRODUCCION']);
  const entradas = movsOrden.filter((m) => m.tipo_movimiento === 'ENTRADA_PRODUCCION');
  assert.equal(entradas.length, 1);
  assert.equal(entradas[0].tipo_movimiento, 'ENTRADA_PRODUCCION');
  assert.equal(entradas[0].cantidad, 20);
  assert.equal((await A('GET', `/api/pedidos/${id}`)).cuerpo.estado, 'EN_PRODUCCION');
  v = await vigentes();
  assert.deepEqual([enOro(v).listo, enOro(v).estado, enPoli(v).listo], [20, 'EN_PRODUCCION', 0]); // lo producido
  assert.equal((await orden(0, 'ANULADA', { motivo: 'Ya entró al inventario' })).status, 409); // finalizada: no se anula

  // Al terminar, el empleado vuelve a estar disponible. Mientras una orden esté en proceso, otro empleado sí puede tomar otra.
  assert.equal((await orden(1, 'EN_PROCESO', { id_empleado: emp1 })).status, 200);
  const fin1 = await orden(1, 'FINALIZADA');
  assert.equal(fin1.cuerpo.cantidad_producida, 500);
  assert.equal(fin1.cuerpo.registros[0].id_empleado, emp1);
  const listo = (await A('GET', `/api/pedidos/${id}`)).cuerpo;
  assert.equal(listo.estado, 'LISTO');
  assert.deepEqual(listo.historial.map((h) => h.estado), ['ABIERTO', 'EN_PRODUCCION', 'LISTO']);

  // Entregar (solo LISTO y con el 10 % restante ya abonado) y luego ya no se puede anular.
  const sinSaldo = await estadoPedido('ENTREGADO');
  assert.equal(sinSaldo.status, 409);
  assert.match(JSON.stringify(sinSaldo.cuerpo), /10 %/);
  assert.equal((await A('POST', '/api/abonos', { id_pedido: id, fecha_abono: `${hoy}T00:00`, valor: '250000', cuenta_bancaria: 'BANCOLOMBIA' })).status, 201);
  assert.equal((await estadoPedido('ENTREGADO')).cuerpo.estado, 'ENTREGADO');
  v = await vigentes();
  assert.ok(!enOro(v) && !enPoli(v), 'un pedido entregado ya no es vigente');
  assert.equal((await estadoPedido('ANULADO', 'Cliente se arrepintió')).status, 409);
  assert.equal((await orden(1, 'ANULADA', { motivo: 'Ya no importa' })).status, 409);

  // Segundo pedido: anularlo anula sus órdenes pendientes y exige el motivo y el permiso.
  const p2 = await A('POST', '/api/pedidos', { ...cuerpo, detalles: [cuerpo.detalles[0]], valor_total: '2000000', pagos: [{ ...cuerpo.pagos[0], valor: '1800000' }] });
  assert.equal(p2.status, 201);
  const id2 = p2.cuerpo.id_pedido;
  assert.equal((await A('PATCH', `/api/pedidos/${id2}/estado`, { estado: 'ANULADO' })).status, 400);
  assert.equal((await s.api('PATCH', `/api/pedidos/${id2}/estado`, { token: contador, cuerpo: { estado: 'ANULADO', motivo: 'Sin permiso' } })).status, 403);
  const an = await A('PATCH', `/api/pedidos/${id2}/estado`, { estado: 'ANULADO', motivo: 'El cliente canceló el pedido' });
  assert.equal(an.status, 200);
  assert.equal(an.cuerpo.estado, 'ANULADO');
  assert.equal(an.cuerpo.motivo_anulacion, 'El cliente canceló el pedido');
  assert.ok(!(await vigentes()).oro.items.some((p) => p.id_pedido === id2), 'un pedido anulado no es vigente');
  const o2 = (await A('GET', '/api/produccion')).cuerpo.find((o) => o.id_pedido === id2);
  assert.equal(o2.estado, 'ANULADA');
  assert.equal((await A('PATCH', `/api/produccion/${o2.id_orden_produccion}/estado`, { estado: 'EN_PROCESO' })).status, 409);
  assert.equal((await A('GET', '/api/pedidos/999999')).status, 404);
  assert.equal((await A('PATCH', '/api/produccion/999999/estado', { estado: 'EN_PROCESO' })).status, 404);
});

test('ventas de pedido: exige pedido LISTO y pagado al 100 %, descuenta el inventario y no pasa de lo que queda', async () => {
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  const cl = await A('POST', '/api/clientes', { tipo_cliente: 'NATURAL', nombre: 'Cliente Venta Pedido', tipo_documento: 'CC', numero_documento: '55001133', pais: 'Colombia', telefono: '3001112266', correo: 'ventapedido@cliente.com' });
  assert.equal(cl.status, 201);
  let oro = (await A('GET', '/api/insumos')).cuerpo.find((i) => i.tipo_insumo === 'ORO' && i.estado === 'ACTIVO');
  if (!oro) {
    // El insumo oro lo crea la primera compra.
    const pr = await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: 'Proveedor Venta Pedido', tipo_documento: 'CC', numero_documento: '44007711' });
    assert.equal((await A('POST', '/api/compras', { fecha_compra: hoy, id_proveedor: pr.cuerpo.id_proveedor, id_acopio: 1, moneda: 'COP', detalles: [{ peso: '100000', ley: '90', precio_unitario: '1000' }] })).status, 201);
    oro = (await A('GET', '/api/insumos')).cuerpo.find((i) => i.tipo_insumo === 'ORO');
  }
  // El oro comprado sale en el lingote producido: se compra de sobra para que las producciones de esta prueba tengan material.
  {
    const prx = await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: `Proveedor Surtido ${Date.now()}`, tipo_documento: 'CC', numero_documento: String(Date.now()).slice(-9) });
    assert.equal((await A('POST', '/api/compras', { fecha_compra: hoy, id_proveedor: prx.cuerpo.id_proveedor, id_acopio: 1, moneda: 'COP', detalles: [{ peso: '100000', ley: '90', precio_unitario: '1000' }] })).status, 201);
  }
  const acopio1 = (await A('GET', '/api/catalogos/acopios')).cuerpo.find((a) => a.id_acopio === 1);
  assert.equal((await A('POST', '/api/inventario/materiales', { nombre: 'Arena venta pedido', cantidad: '10', id_mina: acopio1.id_mina, id_acopio: 1, fecha_ingreso: hoy })).status, 201);
  const arena = (await A('GET', '/api/catalogos/insumos')).cuerpo.find((i) => i.nombre === 'Arena venta pedido');

  // Un pedido de 10 g de oro y 100 g/t de arenas, con el 90 % pagado.
  const ped = await A('POST', '/api/pedidos', {
    id_cliente: cl.cuerpo.id_cliente, id_acopio: 1, fecha_pedido: `${hoy}T09:00`, moneda: 'COP', valor_total: '1500000',
    detalles: [
      { id_insumo: oro.id_insumo, detalle_producto: 'Lingote', cantidad: '10', precio_unitario: '100000' }, // sin nombre de producto: sale del insumo
      { id_insumo: arena.id_insumo, producto: 'Arenas', detalle_producto: 'Molidas', cantidad: '100', precio_unitario: '5000' },
    ],
    pagos: [{ fecha_pago: `${hoy}T00:00`, valor: '1350000', cuenta_bancaria: 'DAVIVIENDA' }],
  });
  assert.equal(ped.status, 201);
  const id = ped.cuerpo.id_pedido;
  assert.equal(ped.cuerpo.detalles[0].producto, oro.nombre);
  assert.equal(ped.cuerpo.detalles[1].producto, 'Arenas'); // si llega un nombre, se respeta
  const cuerpoVenta = (extra = {}) => ({
    origen: 'PEDIDO', id_pedido: id, tipo_material: 'ORO_LINGOTE', cantidad: '4', precio_unitario: '100000', moneda: 'COP', fecha_venta: hoy,
    pais_destino: 'Estados Unidos', direccion_puerto: 'Puerto de Miami', contacto_entrega_nombre: 'John Smith', contacto_entrega_telefono: '3105556677',
    encargado_transporte: 'Carlos Perez', placa_vehiculo: 'ABC123', ...extra,
  });

  // Todavía no: el pedido no está LISTO.
  const antes = await A('POST', '/api/ventas', cuerpoVenta());
  assert.equal(antes.status, 409);
  assert.match(JSON.stringify(antes.cuerpo), /LISTO/);

  // Producción termina las dos órdenes: el pedido queda LISTO, pero falta pagar el 10 %.
  const operario = (await A('POST', '/api/empleados', { nombre_completo: 'Operario Ventas Pedido', cargo: 'Operario', fecha_ingreso: '2026-01-15' })).cuerpo.id_empleado;
  for (const o of (await A('GET', '/api/produccion')).cuerpo.filter((x) => x.id_pedido === id)) {
    assert.equal((await A('PATCH', `/api/produccion/${o.id_orden_produccion}/estado`, { estado: 'EN_PROCESO', id_empleado: operario })).status, 200);
    assert.equal((await A('PATCH', `/api/produccion/${o.id_orden_produccion}/estado`, { estado: 'FINALIZADA' })).status, 200);
  }
  assert.equal((await A('GET', `/api/pedidos/${id}`)).cuerpo.estado, 'LISTO');
  const sinPago = await A('POST', '/api/ventas', cuerpoVenta());
  assert.equal(sinPago.status, 409);
  assert.match(JSON.stringify(sinPago.cuerpo), /100 %/);

  // Abono del saldo (módulo Abonos): no puede pasar de lo que falta (150000) y cuando se completa ya no recibe más.
  const abonar = (valor, extra = {}) => A('POST', '/api/abonos', { id_pedido: id, fecha_abono: `${hoy}T00:00`, valor, cuenta_bancaria: 'BANCOLOMBIA', ...extra });
  assert.equal((await abonar('200000')).status, 400);
  assert.equal((await abonar('0')).status, 400);
  assert.equal((await abonar('1000', { id_pedido: 999999 })).status, 400);
  assert.equal((await s.api('POST', '/api/abonos', { token: contador, cuerpo: { id_pedido: id, fecha_abono: `${hoy}T00:00`, valor: '1000', cuenta_bancaria: 'BANCOLOMBIA' } })).status, 403);
  assert.ok((await A('GET', '/api/abonos/pendientes')).cuerpo.some((p) => p.id_pedido === id)); // todavía tiene saldo
  const abono = await abonar('150000');
  assert.equal(abono.status, 201);
  assert.equal(abono.cuerpo.tipo_abono, 'SALDO');
  assert.equal(abono.cuerpo.estado, 'VIGENTE');
  assert.equal(abono.cuerpo.saldo_pedido, 0);
  const pagado = await A('GET', `/api/pedidos/${id}`);
  assert.equal(pagado.cuerpo.valor_pagado, 1500000);
  assert.equal(pagado.cuerpo.saldo_pendiente, 0);
  assert.equal(pagado.cuerpo.abonos.length, 2);
  assert.equal((await abonar('1000')).status, 409);
  assert.ok(!(await A('GET', '/api/abonos/pendientes')).cuerpo.some((p) => p.id_pedido === id)); // ya no debe nada

  // Anular el abono del saldo: exige motivo, devuelve el saldo al pedido y vuelve a bloquear la venta. El inicial no se anula.
  const inicial = pagado.cuerpo.abonos.find((x) => x.tipo_abono === 'INICIAL');
  assert.equal((await A('PATCH', `/api/abonos/${inicial.id_abono}/anular`, { motivo: 'Error al registrarlo' })).status, 409);
  assert.equal((await A('PATCH', `/api/abonos/${abono.cuerpo.id_abono}/anular`, {})).status, 400);
  const anulado = await A('PATCH', `/api/abonos/${abono.cuerpo.id_abono}/anular`, { motivo: 'Comprobante equivocado' });
  assert.equal(anulado.status, 200);
  assert.equal(anulado.cuerpo.estado, 'ANULADO');
  assert.equal((await A('GET', `/api/pedidos/${id}`)).cuerpo.valor_pagado, 1350000);
  assert.equal((await A('PATCH', `/api/abonos/${abono.cuerpo.id_abono}/anular`, { motivo: 'Otra vez' })).status, 409);
  assert.equal((await abonar('150000')).status, 201); // se vuelve a abonar el saldo

  // Venta de pedido: el cliente y el acopio salen del pedido (aunque lleguen otros), el material sale del inventario.
  const v1 = await A('POST', '/api/ventas', cuerpoVenta({ id_cliente: 999999, id_acopio: 999999 }));
  assert.equal(v1.status, 201);
  assert.equal(v1.cuerpo.origen, 'PEDIDO');
  assert.equal(v1.cuerpo.id_pedido, id);
  assert.equal(v1.cuerpo.id_cliente, cl.cuerpo.id_cliente);
  assert.equal(v1.cuerpo.precio, 400000);
  assert.equal(v1.cuerpo.pago_completo, true);
  const salida = (await A('GET', '/api/inventario')).cuerpo.find((m) => m.id_venta === v1.cuerpo.id_venta);
  assert.equal(salida.tipo_movimiento, 'SALIDA_VENTA');
  assert.equal(salida.cantidad, 4);
  assert.equal(salida.id_pedido, id);

  // El oro producido para el pedido queda conectado al pedido y a la venta que lo consume (10 g producidos - 4 g vendidos = 6 g).
  const ingresoOro = (await A('GET', '/api/inventario')).cuerpo.find((m) => m.id_pedido === id && m.tipo_movimiento === 'ENTRADA_PRODUCCION' && m.tipo_insumo === 'ORO');
  assert.equal(ingresoOro.cantidad, 10);
  assert.deepEqual(ingresoOro.ventas, [{ id_venta: v1.cuerpo.id_venta, cantidad: 4 }]);
  assert.equal(ingresoOro.disponible, 6);

  // No se vende más de lo que queda del pedido (10 g - 4 g = 6 g).
  const exceso = await A('POST', '/api/ventas', cuerpoVenta({ cantidad: '7' }));
  assert.equal(exceso.status, 409);
  assert.match(JSON.stringify(exceso.cuerpo), /quedan 6 g/);
  assert.equal((await A('POST', '/api/ventas', cuerpoVenta({ cantidad: '6' }))).status, 201);
  assert.equal((await A('POST', '/api/ventas', cuerpoVenta({ cantidad: '1' }))).status, 409);

  // Arenas: llevan ley, y salen del inventario de arenas.
  assert.equal((await A('POST', '/api/ventas', cuerpoVenta({ tipo_material: 'ARENAS_POLIMETALICAS', cantidad: '50', precio_unitario: '5000' }))).status, 400); // sin ley
  const vArena = await A('POST', '/api/ventas', cuerpoVenta({ tipo_material: 'ARENAS_POLIMETALICAS', cantidad: '50', precio_unitario: '5000', ley: '35.5' }));
  assert.equal(vArena.status, 201);
  assert.equal(vArena.cuerpo.ley, 35.5);
  assert.equal(vArena.cuerpo.id_insumo, arena.id_insumo);
  assert.equal(vArena.cuerpo.precio, 250000);
  assert.equal((await A('POST', '/api/ventas', { ...cuerpoVenta({ origen: 'DIRECTA', id_cliente: cl.cuerpo.id_cliente, id_acopio: 1, tipo_material: 'ARENAS_POLIMETALICAS', ley: '30' }), id_pedido: null })).status, 400); // la directa es solo de oro

  // Un pedido con ventas no se anula hasta anular sus ventas; al anular una venta, lo vendido vuelve a estar disponible.
  assert.equal((await A('PATCH', `/api/pedidos/${id}/estado`, { estado: 'ANULADO', motivo: 'Ya tiene ventas' })).status, 409);
  assert.equal((await A('PATCH', `/api/ventas/${v1.cuerpo.id_venta}/estado`, { estado: 'ANULADA', motivo: 'Error de digitación' })).status, 200);
  const v3 = await A('POST', '/api/ventas', cuerpoVenta({ cantidad: '4' }));
  assert.equal(v3.status, 201);

  // Editar una venta de pedido: el pedido no cambia aunque se mande otro, y sigue valiendo el tope del pedido.
  const ed = await A('PUT', `/api/ventas/${v3.cuerpo.id_venta}`, cuerpoVenta({ cantidad: '4', pais_destino: 'Canadá', id_pedido: 999999 }));
  assert.equal(ed.status, 200);
  assert.equal(ed.cuerpo.pais_destino, 'Canadá');
  assert.equal(ed.cuerpo.id_pedido, id);
  assert.equal((await A('PUT', `/api/ventas/${v3.cuerpo.id_venta}`, cuerpoVenta({ cantidad: '5' }))).status, 409); // 6 + 5 > 10
});

// ---------- Utilidades ----------
test('el CSV escapa comillas y neutraliza fórmulas', () => {
  const { aCsv } = require('../src/utils/csvUtils');
  const csv = aCsv([{ campo: 'a', titulo: 'A' }, { campo: 'b', titulo: 'B' }], [{ a: 'dice "hola", ok', b: '=SUMA(1;2)' }]);
  assert.ok(csv.startsWith('\uFEFFA,B\r\n'));
  assert.ok(csv.includes('"dice ""hola"", ok"'));
  assert.ok(csv.includes("'=SUMA(1;2)"));
});

// ---------- Módulo Minas y acopios ----------
test('minas y acopios: un solo módulo para crear, editar, inactivar y eliminar ambos', async () => {
  // Minas
  const m = await A('POST', '/api/minas', { nombre: 'Mina La Esperanza', departamento: 'Antioquia', municipio: 'Segovia' });
  assert.equal(m.status, 201);
  assert.equal(m.cuerpo.estado, 'ACTIVO');
  assert.equal(m.cuerpo.cantidad_acopios, 0);
  assert.equal((await A('POST', '/api/minas', { nombre: 'mina la esperanza' })).status, 409); // repetida (sin importar mayúsculas)
  assert.equal((await A('POST', '/api/minas', { nombre: 'ab' })).status, 400);
  const idMina = m.cuerpo.id_mina;

  // Acopios (cada uno de una mina)
  const a = await A('POST', '/api/minas/acopios', { id_mina: idMina, nombre: 'Acopio Norte', direccion: 'Vereda El Salto' });
  assert.equal(a.status, 201);
  assert.equal((await A('POST', '/api/minas/acopios', { id_mina: idMina, nombre: 'acopio norte' })).status, 409);
  assert.equal((await A('POST', '/api/minas/acopios', { id_mina: 99999, nombre: 'Acopio X' })).status, 400); // la mina no existe
  assert.equal((await A('POST', '/api/minas/acopios', { nombre: 'Sin mina' })).status, 400);
  const idAcopio = a.cuerpo.id_acopio;

  // La mina muestra sus acopios; el acopio muestra su mina; se puede buscar y filtrar
  const lista = await A('GET', '/api/minas');
  const suya = lista.cuerpo.find((x) => x.id_mina === idMina);
  assert.equal(suya.cantidad_acopios, 1);
  assert.equal(suya.acopios[0].nombre, 'Acopio Norte');
  const acopios = await A('GET', `/api/minas/acopios?id_mina=${idMina}`);
  assert.equal(acopios.cuerpo.length, 1);
  assert.equal(acopios.cuerpo[0].mina, 'Mina La Esperanza');
  assert.equal((await A('GET', '/api/minas/acopios?buscar=esperanza')).cuerpo.length, 1); // busca también por el nombre de la mina
  assert.equal((await A('GET', '/api/minas?buscar=segovia')).cuerpo.length, 1);

  // Editar
  const e = await A('PUT', `/api/minas/${idMina}`, { nombre: 'Mina La Esperanza Alta' });
  assert.equal(e.status, 200);
  assert.equal(e.cuerpo.nombre, 'Mina La Esperanza Alta');
  assert.equal(e.cuerpo.municipio, 'Segovia'); // lo que no se manda se conserva
  assert.equal((await A('PUT', `/api/minas/acopios/${idAcopio}`, { direccion: 'Km 4 vía Segovia' })).cuerpo.direccion, 'Km 4 vía Segovia');

  // Los formularios (compras, pedidos...) ven el cambio y solo los activos
  const cat = await A('GET', '/api/catalogos/minas');
  assert.equal(cat.cuerpo.find((x) => x.id_mina === idMina).acopios[0].nombre, 'Acopio Norte');
  assert.equal((await A('PATCH', `/api/minas/acopios/${idAcopio}/estado`, { estado: 'INACTIVO' })).cuerpo.estado, 'INACTIVO');
  const cat2 = await A('GET', '/api/catalogos/minas');
  assert.equal(cat2.cuerpo.find((x) => x.id_mina === idMina).acopios[0].estado, 'INACTIVO');
  const catAcopios = await A('GET', '/api/catalogos/acopios');
  assert.equal(catAcopios.cuerpo.find((x) => x.id_acopio === idAcopio).estado, 'INACTIVO');

  // Resumen y exportar
  const r = await A('GET', '/api/minas/resumen');
  assert.ok(r.cuerpo.total >= 1 && r.cuerpo.total_acopios >= 1);
  assert.equal((await A('GET', '/api/minas/exportar')).status, 200);
  assert.equal((await A('GET', '/api/minas/acopios/exportar')).status, 200);

  // Eliminar un acopio suelto, y eliminar una mina se lleva sus acopios (si no se han usado)
  assert.equal((await A('DELETE', `/api/minas/acopios/${idAcopio}`)).status, 204);
  assert.equal((await A('DELETE', `/api/minas/${idMina}`)).status, 204);
  assert.equal((await A('GET', `/api/minas/${idMina}`)).status, 404);

  // Registrar la mina con sus acopios de una vez
  const conAcopios = await A('POST', '/api/minas', { nombre: 'Mina Doble', acopios: ['Acopio Uno', { nombre: 'Acopio Dos', direccion: 'Vereda Alta' }] });
  assert.equal(conAcopios.status, 201);
  assert.equal(conAcopios.cuerpo.cantidad_acopios, 2);
  assert.deepEqual(conAcopios.cuerpo.acopios.map((x) => x.nombre).sort(), ['Acopio Dos', 'Acopio Uno']);
  // Si algún acopio es inválido o está repetido, no se guarda nada (ni la mina)
  assert.equal((await A('POST', '/api/minas', { nombre: 'Mina Rara', acopios: ['Acopio A', 'acopio a'] })).status, 400);
  assert.equal((await A('POST', '/api/minas', { nombre: 'Mina Rara', acopios: ['ab'] })).status, 400);
  assert.equal((await A('GET', '/api/minas?buscar=Mina Rara')).cuerpo.length, 0);
  // Eliminar la mina con sus acopios
  assert.equal((await A('DELETE', `/api/minas/${conAcopios.cuerpo.id_mina}`)).status, 204);
  assert.equal((await A('GET', '/api/minas/acopios?buscar=Acopio Uno')).cuerpo.length, 0);
});

test('minas y acopios: exige permiso del módulo Minas (el Contador solo consulta)', async () => {
  assert.equal((await s.api('GET', '/api/minas', { token: contador })).status, 200);
  assert.equal((await s.api('GET', '/api/minas/acopios', { token: contador })).status, 200);
  assert.equal((await s.api('POST', '/api/minas', { token: contador, cuerpo: { nombre: 'Mina Prohibida' } })).status, 403);
  assert.equal((await s.api('POST', '/api/minas/acopios', { token: contador, cuerpo: { id_mina: 1, nombre: 'Acopio Prohibido' } })).status, 403);
  assert.equal((await s.api('GET', '/api/minas')).status, 401);
});

test('minas y acopios: una mina inactiva no se puede usar en compras ni pedidos', async () => {
  const m = await A('POST', '/api/minas', { nombre: 'Mina Cerrada' });
  const a = await A('POST', '/api/minas/acopios', { id_mina: m.cuerpo.id_mina, nombre: 'Acopio Cerrado' });
  assert.equal(a.status, 201);
  await A('PATCH', `/api/minas/${m.cuerpo.id_mina}/estado`, { estado: 'INACTIVO' });

  const prov = await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: 'Prov Mina Cerrada', tipo_documento: 'CC', numero_documento: '73000444' });
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  const compra = await A('POST', '/api/compras', {
    fecha_compra: hoy, id_proveedor: prov.cuerpo.id_proveedor, id_acopio: a.cuerpo.id_acopio, moneda: 'COP',
    detalles: [{ peso: '10', ley: '90', precio_unitario: '1000' }],
  });
  assert.equal(compra.status, 400);
  assert.ok(compra.cuerpo.error.detalles.some((d) => d.campo === 'id_acopio' && /mina/i.test(d.mensaje)));
});

test('pedido con dos productos: cada producción por su cuenta, el pedido queda LISTO al terminar las dos y se entrega solo con el 10 % abonado', async () => {
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  const cl = await A('POST', '/api/clientes', { tipo_cliente: 'NATURAL', nombre: 'Cliente Dos Productos', tipo_documento: 'CC', numero_documento: '88001199', pais: 'Colombia', telefono: '3001112277', correo: 'dosproductos@cliente.com' });
  assert.equal(cl.status, 201);
  let oro = (await A('GET', '/api/insumos')).cuerpo.find((i) => i.tipo_insumo === 'ORO' && i.estado === 'ACTIVO');
  if (!oro) {
    const pr = await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: 'Proveedor Dos Productos', tipo_documento: 'CC', numero_documento: '33007711' });
    assert.equal((await A('POST', '/api/compras', { fecha_compra: hoy, id_proveedor: pr.cuerpo.id_proveedor, id_acopio: 1, moneda: 'COP', detalles: [{ peso: '100000', ley: '90', precio_unitario: '1000' }] })).status, 201);
    oro = (await A('GET', '/api/insumos')).cuerpo.find((i) => i.tipo_insumo === 'ORO');
  }
  // El oro comprado sale en el lingote producido: se compra de sobra para que las producciones de esta prueba tengan material.
  {
    const prx = await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: `Proveedor Surtido ${Date.now()}`, tipo_documento: 'CC', numero_documento: String(Date.now()).slice(-9) });
    assert.equal((await A('POST', '/api/compras', { fecha_compra: hoy, id_proveedor: prx.cuerpo.id_proveedor, id_acopio: 1, moneda: 'COP', detalles: [{ peso: '100000', ley: '90', precio_unitario: '1000' }] })).status, 201);
  }
  const acopio1 = (await A('GET', '/api/catalogos/acopios')).cuerpo.find((a) => a.id_acopio === 1);
  assert.equal((await A('POST', '/api/inventario/materiales', { nombre: 'Arena dos productos', cantidad: '10', id_mina: acopio1.id_mina, id_acopio: 1, fecha_ingreso: hoy })).status, 201);
  const arena = (await A('GET', '/api/catalogos/insumos')).cuerpo.find((i) => i.nombre === 'Arena dos productos');

  const ped = await A('POST', '/api/pedidos', {
    id_cliente: cl.cuerpo.id_cliente, id_acopio: 1, fecha_pedido: `${hoy}T09:00`, moneda: 'COP', valor_total: '1500000',
    detalles: [
      { id_insumo: oro.id_insumo, detalle_producto: 'Lingote', cantidad: '10', precio_unitario: '100000' },
      { id_insumo: arena.id_insumo, producto: 'Arenas', detalle_producto: 'Molidas', cantidad: '100', precio_unitario: '5000' },
    ],
    pagos: [{ fecha_pago: `${hoy}T00:00`, valor: '1350000', cuenta_bancaria: 'BANCOLOMBIA' }],
  });
  assert.equal(ped.status, 201);
  const id = ped.cuerpo.id_pedido;
  const ordenes = (await A('GET', '/api/produccion')).cuerpo.filter((o) => o.id_pedido === id).sort((a, b) => a.id_orden_produccion - b.id_orden_produccion);
  assert.equal(ordenes.length, 2);
  const emp = async (n) => (await A('POST', '/api/empleados', { nombre_completo: `Operario Dos Productos ${n}`, cargo: 'Operario', fecha_ingreso: '2026-01-15' })).cuerpo.id_empleado;
  const [e1, e2] = [await emp(1), await emp(2)];
  const orden = (n, estado, extra = {}) => A('PATCH', `/api/produccion/${ordenes[n].id_orden_produccion}/estado`, { estado, ...extra });
  const estadoPedido = async () => (await A('GET', `/api/pedidos/${id}`)).cuerpo.estado;

  // Las dos órdenes pueden ir en proceso a la vez con empleados distintos (el mismo empleado no puede con las dos).
  assert.equal((await orden(0, 'EN_PROCESO', { id_empleado: e1 })).status, 200);
  assert.equal((await orden(1, 'EN_PROCESO', { id_empleado: e1 })).status, 409);
  assert.equal((await orden(1, 'EN_PROCESO', { id_empleado: e2 })).status, 200);
  assert.equal(await estadoPedido(), 'EN_PRODUCCION');

  // Da igual en qué orden terminen: solo cuando terminan las dos el pedido queda LISTO.
  assert.equal((await orden(1, 'FINALIZADA')).status, 200);
  assert.equal(await estadoPedido(), 'EN_PRODUCCION');
  assert.equal((await orden(0, 'FINALIZADA')).status, 200);
  assert.equal(await estadoPedido(), 'LISTO');

  // Entregar: sin el 10 % abonado no; con el 10 % abonado sí.
  const patch = (estado) => A('PATCH', `/api/pedidos/${id}/estado`, { estado });
  assert.equal((await patch('ENTREGADO')).status, 409);
  assert.equal((await A('POST', '/api/abonos', { id_pedido: id, fecha_abono: `${hoy}T00:00`, valor: '150000', cuenta_bancaria: 'BANCOLOMBIA' })).status, 201);

  // Se vende cada material por separado desde el mismo pedido (oro y arenas).
  const venta = (extra) => A('POST', '/api/ventas', {
    origen: 'PEDIDO', id_pedido: id, moneda: 'COP', fecha_venta: hoy, pais_destino: 'Estados Unidos', direccion_puerto: 'Puerto de Miami',
    contacto_entrega_nombre: 'John Smith', contacto_entrega_telefono: '3105556677', encargado_transporte: 'Carlos Perez', placa_vehiculo: 'ABC123', ...extra,
  });
  assert.equal((await venta({ tipo_material: 'ORO_LINGOTE', cantidad: '10', precio_unitario: '100000' })).status, 201);
  assert.equal((await venta({ tipo_material: 'ARENAS_POLIMETALICAS', cantidad: '100', precio_unitario: '5000', ley: '35' })).status, 201);

  assert.equal((await patch('ENTREGADO')).status, 200);
  assert.equal(await estadoPedido(), 'ENTREGADO');
});

// ---------- Módulo Leyes ----------
test('leyes: crear, editar, inactivar y eliminar, con su precio unitario', async () => {
  // Las leyes de siempre vienen cargadas con un precio inicial de referencia.
  const lista0 = await A('GET', '/api/leyes');
  assert.equal(lista0.status, 200);
  assert.equal(lista0.cuerpo.find((l) => l.nombre === '24k').precio_unitario, 430000);
  assert.ok(lista0.cuerpo.every((l) => l.precio_unitario > 0));

  const l = await A('POST', '/api/leyes', { nombre: '23k', precio_unitario: '350000' });
  assert.equal(l.status, 201);
  assert.equal(l.cuerpo.precio_unitario, 350000);
  const id = l.cuerpo.id_ley;

  assert.equal((await A('POST', '/api/leyes', { nombre: '23K', precio_unitario: '1' })).status, 409); // repetida
  assert.equal((await A('POST', '/api/leyes', { nombre: '9k' })).status, 400); // falta el precio
  assert.equal((await A('POST', '/api/leyes', { nombre: '9k', precio_unitario: '0' })).status, 400);
  assert.equal((await A('POST', '/api/leyes', { nombre: 'x', precio_unitario: '5' })).status, 400);

  assert.equal((await A('PUT', `/api/leyes/${id}`, { precio_unitario: '360000.5' })).cuerpo.precio_unitario, 360000.5);
  assert.equal((await A('GET', '/api/leyes?buscar=23')).cuerpo.length, 1);
  assert.equal((await A('GET', '/api/leyes/exportar')).status, 200);

  // El catálogo del formulario de compras las ve con su precio.
  const cat = await A('GET', '/api/catalogos/leyes');
  assert.equal(cat.cuerpo.find((x) => x.id_ley === id).precio_unitario, 360000.5);

  assert.equal((await A('PATCH', `/api/leyes/${id}/estado`, { estado: 'INACTIVO' })).cuerpo.estado, 'INACTIVO');
  assert.equal((await A('DELETE', `/api/leyes/${id}`)).status, 204);
  assert.equal((await A('GET', `/api/leyes/${id}`)).status, 404);

  // Agregar una ley desde el detalle de la compra.
  const rapida = await A('POST', '/api/catalogos/leyes', { nombre: '20k', precio_unitario: '300000' });
  assert.equal(rapida.status, 201);
  assert.equal((await s.api('POST', '/api/catalogos/leyes', { token: contador, cuerpo: { nombre: '19k', precio_unitario: '1' } })).status, 403);
});

test('leyes: exige permiso del módulo Leyes (el Contador solo consulta)', async () => {
  assert.equal((await s.api('GET', '/api/leyes', { token: contador })).status, 200);
  assert.equal((await s.api('POST', '/api/leyes', { token: contador, cuerpo: { nombre: '8k', precio_unitario: '1' } })).status, 403);
  assert.equal((await s.api('GET', '/api/leyes')).status, 401);
});

test('compras con ley: guarda la ley elegida, el total sigue siendo peso × precio + regalías, y una ley usada no se elimina', async () => {
  const pr = await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: 'Proveedor con Ley', tipo_documento: 'CC', numero_documento: '66003322' });
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  const ley = await A('POST', '/api/leyes', { nombre: '16k', precio_unitario: '200000' });
  const idLey = ley.cuerpo.id_ley;
  const cuerpo = {
    fecha_compra: hoy, id_proveedor: pr.cuerpo.id_proveedor, id_acopio: 1, moneda: 'COP',
    detalles: [{ id_ley: idLey, peso: '10', precio_unitario: '200000', valor_regalias: '1000' }],
  };
  const c = await A('POST', '/api/compras', cuerpo);
  assert.equal(c.status, 201);
  assert.equal(c.cuerpo.detalles[0].id_ley, idLey);
  assert.equal(c.cuerpo.detalles[0].ley_nombre, '16k');
  assert.equal(c.cuerpo.valor_total, 2001000); // 10 × 200000 + 1000

  assert.equal((await A('POST', '/api/compras', { ...cuerpo, detalles: [{ ...cuerpo.detalles[0], id_ley: 99999 }] })).status, 400);
  assert.equal((await A('DELETE', `/api/leyes/${idLey}`)).status, 409); // ya se usó

  // Inactiva: no se puede usar en una compra nueva, pero la compra que ya la tenía se puede editar.
  await A('PATCH', `/api/leyes/${idLey}/estado`, { estado: 'INACTIVO' });
  assert.equal((await A('POST', '/api/compras', cuerpo)).status, 400);
  assert.equal((await A('PUT', `/api/compras/${c.cuerpo.id_compra}`, cuerpo)).status, 200);
  assert.equal((await A('GET', `/api/compras/${c.cuerpo.id_compra}`)).cuerpo.detalles[0].ley_nombre, '16k');
});

// ---------- Tasa de cambio automática (TRM) ----------
test('tasa de cambio: trae la TRM de la fecha, la guarda en memoria y avisa si la fuente falla', async () => {
  const tasa = require('../src/services/tasaCambioService');
  const fetchReal = global.fetch;
  const pedidos = [];
  try {
    tasa.limpiarCache();
    // Solo se reemplaza la consulta a datos.gov.co; las llamadas de la prueba al servidor pasan al fetch real.
    global.fetch = async (url, ...resto) => {
      if (!String(url).includes('datos.gov.co')) return fetchReal(url, ...resto);
      pedidos.push(String(url));
      return { ok: true, json: async () => [{ valor: '4123.45', vigenciadesde: '2026-11-20T00:00:00.000' }] };
    };
    const r = await A('GET', '/api/catalogos/tasa-cambio?fecha=2026-11-22');
    assert.equal(r.status, 200);
    assert.equal(r.cuerpo.valor, 4123.45);
    assert.equal(r.cuerpo.vigente_desde, '2026-11-20');
    assert.ok(decodeURIComponent(pedidos[0].replace(/\+/g, ' ')).includes("vigenciadesde <= '2026-11-22T23:59:59.999'"));
    await A('GET', '/api/catalogos/tasa-cambio?fecha=2026-11-22');
    assert.equal(pedidos.length, 1); // la segunda salió de la memoria

    assert.equal((await A('GET', '/api/catalogos/tasa-cambio?fecha=22-11-2026')).status, 400);
    assert.equal((await s.api('GET', '/api/catalogos/tasa-cambio')).status, 401);

    tasa.limpiarCache();
    global.fetch = async (url, ...resto) => {
      if (!String(url).includes('datos.gov.co')) return fetchReal(url, ...resto);
      throw new Error('sin internet');
    };
    const falla = await A('GET', '/api/catalogos/tasa-cambio?fecha=2026-11-21');
    assert.equal(falla.status, 503);
  } finally {
    global.fetch = fetchReal;
    tasa.limpiarCache();
  }
});

// ---------- Precio del oro en vivo para las leyes ----------
test('leyes: el precio sale del oro en vivo (gold-api.com) × TRM, proporcional a los quilates', async () => {
  const oro = require('../src/services/precioOroService');
  const tasa = require('../src/services/tasaCambioService');
  assert.equal(oro.quilatesDe('18k'), 18);
  assert.equal(oro.quilatesDe(' 22 K '), 22);
  assert.equal(oro.quilatesDe('Oro de río'), null);
  assert.equal(oro.quilatesDe('30k'), null);

  const fetchReal = global.fetch;
  let pedidosOro = 0;
  try {
    oro.limpiarCache();
    tasa.limpiarCache();
    global.fetch = async (url, ...resto) => {
      if (String(url).includes('gold-api.com')) {
        pedidosOro += 1;
        return { ok: true, json: async () => ({ name: 'Gold', symbol: 'XAU', price: 4000, updatedAt: '2026-11-25T10:00:00Z' }) };
      }
      if (String(url).includes('datos.gov.co')) return { ok: true, json: async () => [{ valor: '3900', vigenciadesde: '2026-11-25T00:00:00.000' }] };
      return fetchReal(url, ...resto);
    };
    // 4000 USD/onza ÷ 31,1034768 g × 3900 COP = 501.553 COP por gramo 24k
    const esperado24 = Math.round((4000 / 31.1034768) * 3900);
    await A('POST', '/api/leyes', { nombre: 'Oro de río', precio_unitario: '111' });

    const m = await A('GET', '/api/leyes/mercado');
    assert.equal(m.status, 200);
    assert.equal(m.cuerpo.precio_24k_gramo, esperado24);
    assert.equal(m.cuerpo.trm, 3900);
    assert.equal(m.cuerpo.leyes.find((l) => l.nombre === '18k').precio_mercado, Math.round((esperado24 * 18) / 24));
    assert.equal(m.cuerpo.leyes.find((l) => l.nombre === 'Oro de río').precio_mercado, null);

    const r = await A('POST', '/api/leyes/actualizar-precios');
    assert.equal(r.status, 200);
    assert.ok(r.cuerpo.omitidas.includes('Oro de río'));
    const lista = (await A('GET', '/api/leyes')).cuerpo;
    assert.equal(lista.find((l) => l.nombre === '24k').precio_unitario, esperado24);
    assert.equal(lista.find((l) => l.nombre === '22k').precio_unitario, Math.round((esperado24 * 22) / 24));
    assert.equal(lista.find((l) => l.nombre === 'Oro de río').precio_unitario, 111); // sin quilates: no se toca
    assert.equal(pedidosOro, 1); // lo demás salió de la memoria

    // El contador solo consulta: no puede actualizar los precios.
    assert.equal((await s.api('POST', '/api/leyes/actualizar-precios', { token: contador })).status, 403);

    // Si la fuente falla, se avisa y no se cambia nada.
    oro.limpiarCache();
    global.fetch = async (url, ...resto) => {
      if (String(url).includes('gold-api.com')) throw new Error('sin internet');
      return fetchReal(url, ...resto);
    };
    assert.equal((await A('POST', '/api/leyes/actualizar-precios')).status, 503);
    assert.equal((await A('GET', '/api/leyes')).cuerpo.find((l) => l.nombre === '24k').precio_unitario, esperado24);
  } finally {
    global.fetch = fetchReal;
    oro.limpiarCache();
    tasa.limpiarCache();
  }
});

// ---------- Departamentos y municipios (DIVIPOLA) y dónde se hizo la compra ----------
test('departamentos: salen de DIVIPOLA (datos.gov.co), con respaldo si la fuente falla, y la compra muestra su departamento', async () => {
  const divipola = require('../src/services/divipolaService');
  assert.equal(divipola.bonito('SANTA ROSA DEL SUR'), 'Santa Rosa del Sur');
  assert.equal(divipola.DEPARTAMENTOS_BASE.length, 33);

  const fetchReal = global.fetch;
  let pedidos = 0;
  try {
    divipola.limpiarCache();
    global.fetch = async (url, ...resto) => {
      if (!String(url).includes('gdxc-w37w')) return fetchReal(url, ...resto);
      pedidos += 1;
      return {
        ok: true,
        json: async () => [
          { cod_dpto: '05', dpto: 'ANTIOQUIA', cod_mpio: '05001', nom_mpio: 'MEDELLÍN' },
          { cod_dpto: '05', dpto: 'ANTIOQUIA', cod_mpio: '05604', nom_mpio: 'REMEDIOS' },
          { cod_dpto: '13', dpto: 'BOLÍVAR', cod_mpio: '13688', nom_mpio: 'SANTA ROSA DEL SUR' },
        ],
      };
    };
    const d = await A('GET', '/api/catalogos/departamentos');
    assert.equal(d.status, 200);
    assert.deepEqual(d.cuerpo.departamentos.map((x) => x.nombre), ['Antioquia', 'Bolívar']);
    const m = await A('GET', '/api/catalogos/municipios?departamento=Antioquia');
    assert.deepEqual(m.cuerpo.municipios, ['Medellín', 'Remedios']);
    assert.deepEqual((await A('GET', '/api/catalogos/municipios?departamento=13')).cuerpo.municipios, ['Santa Rosa del Sur']);
    assert.equal((await A('GET', '/api/catalogos/municipios?departamento=Narnia')).status, 400);
    assert.equal((await A('GET', '/api/catalogos/municipios')).status, 400);
    assert.equal((await s.api('GET', '/api/catalogos/departamentos')).status, 401);
    assert.equal(pedidos, 1); // lo demás salió de la memoria

    // Sin la fuente: los 33 departamentos de respaldo, sin municipios.
    divipola.limpiarCache();
    global.fetch = async (url, ...resto) => {
      if (String(url).includes('gdxc-w37w')) throw new Error('sin internet');
      return fetchReal(url, ...resto);
    };
    const r = await A('GET', '/api/catalogos/departamentos');
    assert.equal(r.cuerpo.departamentos.length, 33);
    assert.equal(r.cuerpo.municipios_disponibles, false);
    assert.deepEqual((await A('GET', '/api/catalogos/municipios?departamento=Antioquia')).cuerpo.municipios, []);
  } finally {
    global.fetch = fetchReal;
    divipola.limpiarCache();
  }

  // La compra trae el departamento y el municipio de la mina de su acopio.
  const mina = await A('POST', '/api/minas', { nombre: 'Mina Remedios Norte', departamento: 'Antioquia', municipio: 'Remedios' });
  assert.equal(mina.status, 201);
  const acopio = await A('POST', '/api/minas/acopios', { id_mina: mina.cuerpo.id_mina, nombre: 'Acopio Remedios' });
  const pr = await A('POST', '/api/proveedores', { tipo_proveedor: 'NATURAL', razon_social: 'Proveedor Departamento', tipo_documento: 'CC', numero_documento: '66003344' });
  const compra = await A('POST', '/api/compras', {
    fecha_compra: new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }), id_proveedor: pr.cuerpo.id_proveedor, id_acopio: acopio.cuerpo.id_acopio,
    moneda: 'COP', detalles: [{ peso: '5', ley: '90', precio_unitario: '1000' }],
  });
  assert.equal(compra.status, 201);
  assert.equal(compra.cuerpo.departamento, 'Antioquia');
  assert.equal(compra.cuerpo.municipio, 'Remedios');
  assert.equal(compra.cuerpo.mina, 'Mina Remedios Norte');
  const lista = (await A('GET', '/api/compras')).cuerpo;
  assert.equal(lista.find((c) => c.id_compra === compra.cuerpo.id_compra).departamento, 'Antioquia');

  // Si el formulario manda su departamento, la compra guarda ese (y al editar se puede cambiar).
  const hoyBogota = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  const propia = await A('POST', '/api/compras', {
    fecha_compra: hoyBogota, id_proveedor: pr.cuerpo.id_proveedor, id_acopio: acopio.cuerpo.id_acopio, departamento: 'Bolívar',
    moneda: 'COP', detalles: [{ peso: '5', ley: '90', precio_unitario: '1000' }],
  });
  assert.equal(propia.status, 201);
  assert.equal(propia.cuerpo.departamento, 'Bolívar');
  const editada = await A('PUT', `/api/compras/${propia.cuerpo.id_compra}`, {
    fecha_compra: hoyBogota, id_proveedor: pr.cuerpo.id_proveedor, id_acopio: acopio.cuerpo.id_acopio, departamento: 'Chocó',
    moneda: 'COP', detalles: [{ peso: '5', ley: '90', precio_unitario: '1000' }],
  });
  assert.equal(editada.status, 200);
  assert.equal((await A('GET', `/api/compras/${propia.cuerpo.id_compra}`)).cuerpo.departamento, 'Chocó');
  assert.equal((await A('POST', '/api/compras', { ...{ fecha_compra: hoyBogota, id_proveedor: pr.cuerpo.id_proveedor, id_acopio: acopio.cuerpo.id_acopio, moneda: 'COP', detalles: [{ peso: '5', ley: '90', precio_unitario: '1000' }] }, departamento: 'x'.repeat(81) })).status, 400);
});

// ---------- Las fuentes externas nunca hacen esperar dos veces ----------
test('fuentes externas: tras un fallo no se reintenta al instante, y los departamentos vencidos se responden sin esperar', async () => {
  const oro = require('../src/services/precioOroService');
  const tasa = require('../src/services/tasaCambioService');
  const divipola = require('../src/services/divipolaService');
  const fetchReal = global.fetch;
  try {
    // Oro caído: el primer intento falla (503) y los siguientes, durante la pausa, responden sin volver a llamar a la fuente.
    oro.limpiarCache(); tasa.limpiarCache();
    let llamadasOro = 0;
    global.fetch = async (url, ...resto) => {
      if (String(url).includes('gold-api.com')) { llamadasOro += 1; throw new Error('sin internet'); }
      return fetchReal(url, ...resto);
    };
    assert.equal((await A('GET', '/api/leyes/mercado')).status, 503);
    assert.equal((await A('GET', '/api/leyes/mercado')).status, 503);
    assert.equal((await A('POST', '/api/leyes/actualizar-precios')).status, 503);
    assert.equal(llamadasOro, 1);

    // Departamentos: con datos completos guardados, si vencen se responde de inmediato con ellos (y se renueva por detrás).
    divipola.limpiarCache();
    let llamadasDane = 0;
    const filas = [{ cod_dpto: '05', dpto: 'ANTIOQUIA', cod_mpio: '05001', nom_mpio: 'MEDELLÍN' }];
    global.fetch = async (url, ...resto) => {
      if (!String(url).includes('gdxc-w37w')) return fetchReal(url, ...resto);
      llamadasDane += 1;
      return { ok: true, json: async () => filas };
    };
    assert.deepEqual((await A('GET', '/api/catalogos/municipios?departamento=Antioquia')).cuerpo.municipios, ['Medellín']);
    assert.equal(llamadasDane, 1);
    // La fuente se cae y la memoria vence: sigue contestando con lo que tenía, sin quedarse esperando.
    global.fetch = async (url, ...resto) => {
      if (String(url).includes('gdxc-w37w')) { llamadasDane += 1; throw new Error('sin internet'); }
      return fetchReal(url, ...resto);
    };
    const realNow = Date.now;
    Date.now = () => realNow() + 25 * 60 * 60 * 1000; // pasaron más de 24 horas
    try {
      // (se llama al servicio directo: con el reloj adelantado la sesión de la prueba también vencería)
      const r = await divipola.municipios('Antioquia');
      assert.deepEqual(r.municipios, ['Medellín']);
      assert.equal(r.municipios_disponibles, true);
    } finally {
      Date.now = realNow;
    }
  } finally {
    global.fetch = fetchReal;
    oro.limpiarCache(); tasa.limpiarCache(); divipola.limpiarCache();
  }
});
