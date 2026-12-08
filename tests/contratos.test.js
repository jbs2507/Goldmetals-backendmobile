const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarServidor } = require('./helpers');
const { construirContrato } = require('../src/services/contratos/plantillaColaboracion');
const { conMiles, partesDeFecha } = require('../src/services/contratos/letras');
const empresa = require('../src/config/empresa');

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
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF');

let n = 0;
async function nuevoCliente(extra = {}) {
  n += 1;
  const r = await A('POST', '/api/clientes', {
    tipo_cliente: 'JURIDICA', nombre: `Grupo Prueba ${n} S.A.S.`, tipo_documento: 'NIT', numero_documento: `90082871${n}-1`,
    representante_nombre: 'Jhon Eliecer Arredondo Giraldo', representante_correo: 'rep@prueba.co',
    pais: 'Colombia', telefono: '3137626639', correo: `gerencia${n}@prueba.co`, ...extra,
  });
  assert.equal(r.status, 201, JSON.stringify(r.cuerpo));
  return r.cuerpo;
}

const DATOS = { ciudad: 'Medellín (Antioquia)', direccion: 'Carrera 49 Numero 50 -22 Of. 312A', representante_documento: '8.071.610', alias: 'btg', fecha_contrato: '2026-09-02' };

async function bajar(ruta, token = admin) {
  const r = await fetch(s.base + ruta, { headers: { Authorization: `Bearer ${token}` } });
  return { status: r.status, tipo: r.headers.get('content-type'), disp: r.headers.get('content-disposition'), buffer: Buffer.from(await r.arrayBuffer()) };
}

async function subirPdf(ruta, token = admin, cuerpo = PDF) {
  const r = await fetch(s.base + ruta, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/pdf' }, body: cuerpo });
  const texto = await r.text();
  return { status: r.status, cuerpo: texto ? JSON.parse(texto) : null };
}

// ---------- Plantilla ----------
test('plantilla: pone los datos del cliente y de la empresa, sin restos de variables', () => {
  const cliente = {
    nombre: 'Grupo BTG S.A.S.', tipo_cliente: 'JURIDICA', tipo_documento: 'NIT', numero_documento: '901828719-1', ciudad: 'Medellín (Antioquia)',
    direccion: 'Carrera 49 Numero 50 -22', telefono: '3137626639', correo: 'gerencia@btg.co', representante_nombre: 'Jhon Eliecer Arredondo Giraldo', representante_documento: '8071610',
  };
  const bloques = construirContrato({ cliente, empresa, alias: 'BTG', fecha: '2026-09-02' });
  const texto = bloques.map((b) => b.x || (b.lineas || []).join(' ')).join('\n');
  assert.match(texto, /Nit\. No\. 901\.828\.719-1\./);
  assert.match(texto, /JHON ELIECER ARREDONDO GIRALDO, mayor de edad, identificado\(a\) con la cédula de ciudadanía No\. 8\.071\.610\./);
  assert.match(texto, /a los dos \(02\) días del mes de septiembre de 2026/);
  assert.match(texto, /gerencia@btg\.co/);
  assert.match(texto, /m\.metalsgoldsas@gmail\.com/);
  assert.match(texto, /Carrera 49 Numero 50 -22/);
  assert.doesNotMatch(texto, /undefined|null|\$\{|\[object/);
  assert.equal(bloques.filter((b) => b.t === 'firma').length, 2);
});

test('plantilla: con el nombre corto por defecto no queda ningún BTG', () => {
  const cliente = { nombre: 'Acme Metales S.A.S.', tipo_cliente: 'JURIDICA', tipo_documento: 'NIT', numero_documento: '900111222-3', ciudad: 'Cali', direccion: 'Calle 1 # 2-3', telefono: '3001112233', correo: 'a@acme.co', representante_nombre: 'Ana Gómez', representante_documento: '43123456' };
  const texto = construirContrato({ cliente, empresa, fecha: '2026-10-08' }).map((b) => b.x || (b.lineas || []).join(' ')).join('\n');
  assert.doesNotMatch(texto, /BTG/);
  assert.match(texto, /\*\*EL CLIENTE\*\* asumirá/);
  assert.match(texto, /de EL CLIENTE|Obligaciones de EL CLIENTE/);
});

test('plantilla: persona natural firma en nombre propio', () => {
  const cliente = { nombre: 'Pedro Pérez', tipo_cliente: 'NATURAL', tipo_documento: 'CC', numero_documento: '71123456', ciudad: 'Bello', direccion: 'Calle 10 # 20-30', telefono: '3001112233', correo: 'p@correo.co' };
  const texto = construirContrato({ cliente, empresa, fecha: '2026-10-08' }).map((b) => b.x || (b.lineas || []).join(' ')).join('\n');
  assert.match(texto, /cédula de ciudadanía No\. 71\.123\.456/);
  assert.match(texto, /actúa en nombre propio/);
  assert.doesNotMatch(texto, /Representante legal: PEDRO/);
});

test('letras: miles y fechas', () => {
  assert.equal(conMiles('8071610'), '8.071.610');
  assert.equal(conMiles('901828719-1'), '901.828.719-1');
  assert.equal(conMiles('AB-123'), 'AB-123');
  assert.deepEqual(partesDeFecha('2026-09-02'), { dia: 'dos (02)', mes: 'septiembre', anio: '2026' });
  assert.equal(partesDeFecha('2026-12-31').dia, 'treinta y uno (31)');
});

// ---------- Flujo ----------
test('contratos: sin contrato, faltan datos y se piden al generar', async () => {
  const c = await nuevoCliente();
  const r = await A('GET', `/api/clientes/${c.id_cliente}/contratos`);
  assert.equal(r.status, 200);
  assert.equal(r.cuerpo.estado, 'SIN_CONTRATO');
  assert.deepEqual(r.cuerpo.faltan, ['ciudad', 'direccion', 'representante_documento']);
  assert.deepEqual(r.cuerpo.contratos, []);

  const mal = await A('POST', `/api/clientes/${c.id_cliente}/contratos`, {});
  assert.equal(mal.status, 400);
  assert.deepEqual(mal.cuerpo.error.detalles.map((d) => d.campo).sort(), ['ciudad', 'direccion', 'representante_documento']);

  const malFecha = await A('POST', `/api/clientes/${c.id_cliente}/contratos`, { ...DATOS, fecha_contrato: '2026-02-31' });
  assert.equal(malFecha.status, 400);
  assert.equal(malFecha.cuerpo.error.detalles[0].campo, 'fecha_contrato');
});

test('contratos: generar guarda los datos en la ficha, se descarga en Word y PDF y recorre los estados hasta firmado', async () => {
  const c = await nuevoCliente();
  const id = c.id_cliente;

  const g = await A('POST', `/api/clientes/${id}/contratos`, DATOS);
  assert.equal(g.status, 201, JSON.stringify(g.cuerpo));
  assert.equal(g.cuerpo.estado, 'GENERADO');
  assert.equal(g.cuerpo.alias, 'BTG');
  assert.equal((await A('GET', `/api/clientes/${id}/contratos`)).cuerpo.alias_sugerido, `PRUEBA ${n}`);
  assert.equal(g.cuerpo.fecha_contrato, '2026-09-02');
  assert.equal(g.cuerpo.usuario_genera, 'Administrador');
  const idContrato = g.cuerpo.id_contrato;

  // Los datos quedaron en la ficha (cédula sin puntos).
  const ficha = (await A('GET', `/api/clientes/${id}`)).cuerpo;
  assert.equal(ficha.ciudad, 'Medellín (Antioquia)');
  assert.equal(ficha.direccion, 'Carrera 49 Numero 50 -22 Of. 312A');
  assert.equal(ficha.representante_documento, '8071610');
  assert.deepEqual((await A('GET', `/api/clientes/${id}/contratos`)).cuerpo.faltan, []);

  // Word y PDF.
  const word = await bajar(`/api/clientes/${id}/contratos/${idContrato}/archivo`);
  assert.equal(word.status, 200);
  assert.match(word.tipo, /wordprocessingml/);
  assert.equal(word.buffer.subarray(0, 2).toString(), 'PK');
  assert.match(decodeURIComponent(word.disp), /Contrato_colaboracion_Grupo_Prueba_\d+_S_A_S_2026-09-02\.docx/);
  const pdf = await bajar(`/api/clientes/${id}/contratos/${idContrato}/archivo?formato=pdf`);
  assert.equal(pdf.status, 200);
  assert.equal(pdf.tipo, 'application/pdf');
  assert.equal(pdf.buffer.subarray(0, 5).toString(), '%PDF-');
  assert.equal((await bajar(`/api/clientes/${id}/contratos/${idContrato}/archivo?formato=txt`)).status, 409);

  // A notaría (una sola vez).
  const nt = await A('PATCH', `/api/clientes/${id}/contratos/${idContrato}/notaria`);
  assert.equal(nt.status, 200);
  assert.equal(nt.cuerpo.estado, 'EN_NOTARIA');
  assert.ok(nt.cuerpo.fecha_notaria);
  assert.equal((await A('PATCH', `/api/clientes/${id}/contratos/${idContrato}/notaria`)).status, 409);

  // Solo se acepta un PDF.
  const sinArchivo = await A('POST', `/api/clientes/${id}/contratos/${idContrato}/firmado`);
  assert.ok([400, 415].includes(sinArchivo.status), String(sinArchivo.status));
  const noPdf = await subirPdf(`/api/clientes/${id}/contratos/${idContrato}/firmado?nombre=x.pdf`, admin, Buffer.from('esto no es un pdf'));
  assert.equal(noPdf.status, 400);

  // Firmado: queda en los documentos del cliente.
  const f = await subirPdf(`/api/clientes/${id}/contratos/${idContrato}/firmado?nombre=contrato_firmado.pdf`);
  assert.equal(f.status, 201, JSON.stringify(f.cuerpo));
  assert.equal(f.cuerpo.estado, 'FIRMADO');
  assert.ok(f.cuerpo.id_documento);
  assert.deepEqual(f.cuerpo.historial.map((h) => h.estado), ['GENERADO', 'EN_NOTARIA', 'FIRMADO']);
  const conDocs = (await A('GET', `/api/clientes/${id}`)).cuerpo;
  const doc = conDocs.documentos.find((d) => d.tipo === 'CONTRATO');
  assert.equal(doc.nombre_archivo, 'contrato_firmado.pdf');
  assert.equal(doc.id_documento, f.cuerpo.id_documento);

  // Ya firmado: no se firma ni se genera otro.
  assert.equal((await subirPdf(`/api/clientes/${id}/contratos/${idContrato}/firmado`)).status, 409);
  assert.equal((await A('POST', `/api/clientes/${id}/contratos`, DATOS)).status, 409);
  const lista = (await A('GET', `/api/clientes/${id}/contratos`)).cuerpo;
  assert.equal(lista.estado, 'FIRMADO');
  assert.equal(lista.contratos.length, 1);

  // Eliminar el cliente se lleva sus contratos y documentos.
  assert.equal((await A('DELETE', `/api/clientes/${id}`)).status, 204);
  assert.equal((await A('GET', `/api/clientes/${id}/contratos`)).status, 404);
});

test('contratos: generar de nuevo antes de firmar reemplaza al anterior; el archivo no cambia con la ficha', async () => {
  const c = await nuevoCliente();
  const id = c.id_cliente;
  const primero = (await A('POST', `/api/clientes/${id}/contratos`, { ...DATOS, guardar_en_ficha: false })).cuerpo;
  // guardar_en_ficha:false no toca la ficha.
  assert.equal((await A('GET', `/api/clientes/${id}`)).cuerpo.direccion, null);
  const antes = await bajar(`/api/clientes/${id}/contratos/${primero.id_contrato}/archivo?formato=pdf`);

  const segundo = (await A('POST', `/api/clientes/${id}/contratos`, { ...DATOS, direccion: 'Calle 8 B 65 191' })).cuerpo;
  assert.notEqual(segundo.id_contrato, primero.id_contrato);
  const lista = (await A('GET', `/api/clientes/${id}/contratos`)).cuerpo;
  assert.equal(lista.estado, 'GENERADO');
  assert.equal(lista.vigente.id_contrato, segundo.id_contrato);
  assert.deepEqual(lista.contratos.map((x) => x.estado), ['GENERADO', 'REEMPLAZADO']);
  assert.equal((await A('GET', `/api/clientes/${id}`)).cuerpo.direccion, 'Calle 8 B 65 191');

  // El primero (reemplazado) sigue bajando igual que antes y ya no se puede firmar.
  const despues = await bajar(`/api/clientes/${id}/contratos/${primero.id_contrato}/archivo?formato=pdf`);
  assert.equal(despues.status, 200);
  assert.equal(despues.buffer.length, antes.buffer.length);
  assert.equal((await subirPdf(`/api/clientes/${id}/contratos/${primero.id_contrato}/firmado`)).status, 409);
});

test('contratos: persona natural no pide cédula de representante', async () => {
  const c = await nuevoCliente({ tipo_cliente: 'NATURAL', nombre: 'Pedro Pérez', tipo_documento: 'CC', numero_documento: `7112345${n}`, representante_nombre: undefined, representante_correo: undefined });
  const r = await A('GET', `/api/clientes/${c.id_cliente}/contratos`);
  assert.deepEqual(r.cuerpo.faltan, ['ciudad', 'direccion']);
  const g = await A('POST', `/api/clientes/${c.id_cliente}/contratos`, { ciudad: 'Bello', direccion: 'Calle 10 # 20-30' });
  assert.equal(g.status, 201, JSON.stringify(g.cuerpo));
  assert.equal(g.cuerpo.alias, 'EL CLIENTE');
  assert.equal((await bajar(`/api/clientes/${c.id_cliente}/contratos/${g.cuerpo.id_contrato}/archivo`)).status, 200);
});

test('contratos: un contrato es de su cliente y los permisos se respetan', async () => {
  const a = await nuevoCliente();
  const b = await nuevoCliente();
  const g = (await A('POST', `/api/clientes/${a.id_cliente}/contratos`, DATOS)).cuerpo;

  // De otro cliente o inexistente: 404.
  assert.equal((await bajar(`/api/clientes/${b.id_cliente}/contratos/${g.id_contrato}/archivo`)).status, 404);
  assert.equal((await bajar(`/api/clientes/${a.id_cliente}/contratos/99999/archivo`)).status, 404);
  assert.equal((await A('PATCH', `/api/clientes/${b.id_cliente}/contratos/${g.id_contrato}/notaria`)).status, 404);

  // Sin sesión: 401. Contador (ver y descargar, no editar): puede ver y bajar, no generar ni firmar.
  assert.equal((await s.api('GET', `/api/clientes/${a.id_cliente}/contratos`)).status, 401);
  assert.equal((await s.api('GET', `/api/clientes/${a.id_cliente}/contratos`, { token: contador })).status, 200);
  assert.equal((await bajar(`/api/clientes/${a.id_cliente}/contratos/${g.id_contrato}/archivo`, contador)).status, 200);
  assert.equal((await s.api('POST', `/api/clientes/${b.id_cliente}/contratos`, { token: contador, cuerpo: DATOS })).status, 403);
  assert.equal((await s.api('PATCH', `/api/clientes/${a.id_cliente}/contratos/${g.id_contrato}/notaria`, { token: contador })).status, 403);
  assert.equal((await subirPdf(`/api/clientes/${a.id_cliente}/contratos/${g.id_contrato}/firmado`, contador)).status, 403);
});

test('plantilla: nombre corto y membrete salen del cliente', () => {
  const { aliasSugerido, membrete } = require('../src/services/contratos/plantillaColaboracion');
  assert.equal(aliasSugerido('Grupo BTG S.A.S.'), 'BTG');
  assert.equal(aliasSugerido('Acme Metales S.A.S'), 'ACME METALES');
  assert.equal(aliasSugerido('Sociedad Minera del Chocó LTDA'), 'MINERA DEL CHOCÓ');
  assert.equal(aliasSugerido('Pedro Pérez', 'NATURAL'), 'EL CLIENTE');
  assert.deepEqual(
    membrete({ cliente: { nombre: 'Grupo BTG S.A.S.', tipo_documento: 'NIT', numero_documento: '901828719-1', correo: 'gerenciagrupobtg@gmail.com', telefono: '3137626639' } }),
    { encabezado: 'GRUPO BTG', pie: 'NIT: 901.828.719-1 / gerenciagrupobtg@gmail.com / (+57) 3137626639' },
  );
});
