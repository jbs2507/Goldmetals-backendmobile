const test = require('node:test');
const assert = require('node:assert/strict');
require('./helpers'); // primero: fija NODE_ENV=test antes de cargar el resto
const MemoryModel = require('../src/models/MemoryModel');
const PgModel = require('../src/models/PgModel');
const Venta = require('../src/models/Venta');
const Compra = require('../src/models/Compra');
const { en, ne, desde } = require('../src/models/criterios');
const dashboardService = require('../src/services/dashboardService');
const { hoyISO, sumarMeses } = require('../src/utils/fechaUtils');

test('en() y desde(): el SQL que arma PgModel (una sola consulta, con parámetros)', () => {
  const { sql, valores } = PgModel.construirWhere({ id: en([1, 2]), estado: ne('X'), f: desde('2026-01-01') });
  assert.equal(sql, ' WHERE id = ANY($1) AND estado IS DISTINCT FROM $2 AND f >= $3');
  assert.deepEqual(valores, [[1, 2], 'X', '2026-01-01']);
  // lista vacía: sigue siendo ANY de un arreglo vacío (no coincide nada), nunca un SQL roto
  assert.equal(PgModel.construirWhere({ id: en([]) }).sql, ' WHERE id = ANY($1)');
});

test('en() y desde(): el modelo en memoria responde igual que la base', async () => {
  const m = new MemoryModel('t', {
    idCampo: 'id',
    semilla: [
      { id: 1, estado: 'A', dia: '2025-12-31', ts: new Date('2025-12-31T23:59:59Z') },
      { id: 2, estado: 'B', dia: '2026-01-01', ts: new Date('2026-01-01T00:00:00Z') },
      { id: 3, estado: 'C', dia: '2026-03-05', ts: new Date('2026-03-05T10:00:00Z') },
    ],
  });
  assert.deepEqual((await m.findAll({ id: en([1, 3]) })).map((f) => f.id), [1, 3]);
  assert.deepEqual((await m.findAll({ estado: en(['B', 'C', 'Z']) })).map((f) => f.id), [2, 3]);
  assert.deepEqual(await m.findAll({ id: en([]) }), []);
  assert.deepEqual((await m.findAll({ id: en([1, 2, 3]), estado: ne('B') })).map((f) => f.id), [1, 3]);
  // desde: inclusivo en el borde, con fechas como texto (DATE) y como Date (TIMESTAMP)
  assert.deepEqual((await m.findAll({ dia: desde('2026-01-01') })).map((f) => f.id), [2, 3]);
  assert.deepEqual((await m.findAll({ ts: desde('2026-01-01') })).map((f) => f.id), [2, 3]);
});

test('dashboard: leer solo la ventana de fechas da EXACTAMENTE lo mismo que leer todo el historial', async () => {
  const hoy = hoyISO();
  const dia = (iso, d) => new Date(Date.parse(`${iso}T00:00:00Z`) + d * 86400000).toISOString().slice(0, 10);
  const inicioGrafica = `${sumarMeses(hoy, -5).slice(0, 7)}-01`;
  const enero = `${hoy.slice(0, 4)}-01-01`;
  // fechas justo en los bordes de la ventana, y otras repartidas en 3 años
  const bordes = [dia(inicioGrafica, -1), inicioGrafica, dia(inicioGrafica, 1), dia(enero, -1), enero, dia(enero, 1), hoy, dia(hoy, -1)];
  let semilla = 7;
  const azar = () => (semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648;
  const materiales = ['ORO', 'POLIMETALICO'];
  const monedas = ['COP', 'USD'];
  const estados = ['APROBADA', 'ANULADA', 'PENDIENTE'];
  for (let i = 0; i < 300; i++) {
    const f = i < bordes.length * 3 ? bordes[i % bordes.length] : dia(hoy, -Math.floor(azar() * 1100));
    await Venta.create({ fecha_venta: f, precio: Math.round(azar() * 1e6), moneda: monedas[i % 2], tasa_cambio: 4000, tipo_material: materiales[i % 2], estado: estados[i % 3] });
    await Compra.create({ fecha_compra: new Date(`${f}T00:00:00Z`), valor_total: Math.round(azar() * 1e6), moneda: monedas[(i + 1) % 2], tasa_cambio: 4100, estado: estados[(i + 1) % 3] });
  }

  const conVentana = (await dashboardService.resumen()).finanzas;

  // Versión "vieja": las mismas lecturas, pero ignorando el filtro (trae todo el historial).
  const leerVentas = Venta.findAll.bind(Venta);
  const leerCompras = Compra.findAll.bind(Compra);
  Venta.findAll = () => leerVentas();
  Compra.findAll = () => leerCompras();
  let conTodo;
  try {
    conTodo = (await dashboardService.resumen()).finanzas;
  } finally {
    Venta.findAll = leerVentas;
    Compra.findAll = leerCompras;
  }
  assert.deepEqual(conVentana, conTodo);

  // y de verdad lee menos: con la ventana no llegan las filas de hace años
  const inicio = [inicioGrafica, enero].sort()[0];
  assert.ok((await leerVentas({ fecha_venta: desde(inicio) })).length < (await leerVentas()).length);
});

test('hoyISO reutiliza el formateador y da el mismo día que uno nuevo (varias zonas, bordes de medianoche, años bisiestos)', () => {
  const { hoyISO } = require('../src/utils/fechaUtils');
  const fresco = (fecha, zona) => new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' }).format(fecha);
  const instantes = ['2026-01-01T04:59:59Z', '2026-01-01T05:00:00Z', '2024-02-29T23:59:59Z', '2024-03-01T04:59:59Z', '2026-12-31T23:59:59Z', '2027-01-01T00:00:00Z'].map((x) => new Date(x));
  let semilla = 5;
  for (let i = 0; i < 300; i++) instantes.push(new Date(Date.UTC(2020, 0, 1) + Math.floor(((semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648) * 8 * 365 * 86400000)));
  for (const zona of ['America/Bogota', 'UTC', 'Asia/Tokyo', 'America/New_York']) {
    for (const f of instantes) assert.equal(hoyISO(f, zona), fresco(f, zona), `${f.toISOString()} en ${zona}`);
  }
  assert.equal(hoyISO(new Date('2026-05-01T04:59:59Z')), '2026-04-30'); // 11:59 p. m. del 30-abr en Colombia
  assert.equal(hoyISO(new Date('2026-05-01T05:00:00Z')), '2026-05-01');
});
