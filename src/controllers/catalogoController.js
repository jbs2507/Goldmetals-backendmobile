const tipoService = require('../services/tipoIdentificacionService');
const compraService = require('../services/compraService');
const origenService = require('../services/origenService');
const leyService = require('../services/leyService');
const tasaCambioService = require('../services/tasaCambioService');
const divipolaService = require('../services/divipolaService');
const catalogoService = require('../services/catalogoService');
const { soloTexto } = require('../utils/listaUtils');

// ?persona=NATURAL | JURIDICA devuelve solo los documentos que admite ese tipo de persona.
const tiposIdentificacion = async (req, res) => res.json(await tipoService.listar({ persona: soloTexto(req.query.persona) }));

// Acopios (con su mina) para el formulario de compras.
const acopios = async (req, res) => res.json(await compraService.acopiosConMina());

// Minas con sus acopios (formulario de insumos) y alta de nuevas desde ese formulario.
const minas = async (req, res) => res.json(await origenService.listarMinas());
const crearMina = async (req, res) => res.status(201).json(await origenService.crearMina(req.body || {}));
const crearAcopio = async (req, res) => res.status(201).json(await origenService.crearAcopio(req.body || {}));

// Leyes del oro (con su precio unitario) para el detalle de la compra, y alta de una nueva desde ese formulario.
const leyes = async (req, res) => res.json(await leyService.catalogo());
const crearLey = async (req, res) => res.status(201).json(await leyService.crear(req.body || {}));

// Departamentos de Colombia (DIVIPOLA/DANE) y los municipios de uno: ?departamento=05 o ?departamento=Antioquia.
const departamentos = async (req, res) => res.json(await divipolaService.departamentos());
const municipios = async (req, res) => res.json(await divipolaService.municipios(soloTexto(req.query.departamento)));

// Tasa de cambio (TRM) de una fecha para las compras en dólares: ?fecha=AAAA-MM-DD (hoy si no se indica).
const tasaCambio = async (req, res) => res.json(await tasaCambioService.obtener(soloTexto(req.query.fecha)));

// Insumos activos (oro y polimetálicos) para elegirlos en el formulario de pedidos, sin exigir el permiso del módulo Insumos.
const insumos = async (req, res) => res.json(await catalogoService.insumosActivos());

// Ingresos de insumo (ORO-001, POL-001...) que todavía se pueden pedir en el formulario de pedidos.
const ingresosInsumo = async (req, res) => res.json(await catalogoService.ingresosInsumoDisponibles());

module.exports = { tiposIdentificacion, acopios, minas, leyes, departamentos, municipios, tasaCambio, insumos, ingresosInsumo, crearMina, crearAcopio, crearLey };
