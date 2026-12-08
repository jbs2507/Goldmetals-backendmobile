const express = require('express');

const router = express.Router();
const { paginacion } = require('../middlewares/paginacion');

router.use(paginacion); // ?limite=50&pagina=2 en cualquier listado (opcional)

router.use('/health', require('./healthRoutes'));
router.use('/auth', require('./authRoutes'));
router.use('/usuarios', require('./usuarioRoutes'));
router.use('/roles', require('./rolRoutes'));
router.use('/auth', require('./recuperacionRoutes').auth);
router.use('/auth', require('./verificacionRoutes').auth); // confirmar el correo con el código
router.use('/auth', require('./perfilRoutes'));
router.use('/usuarios', require('./recuperacionRoutes').usuarios);
router.use('/usuarios', require('./verificacionRoutes').usuarios);
router.use('/catalogos', require('./catalogoRoutes'));
router.use('/dashboard', require('./dashboardRoutes'));
router.use('/minas', require('./minaRoutes')); // módulo Minas y acopios
router.use('/leyes', require('./leyRoutes')); // módulo Leyes (leyes del oro con su precio)
router.use('/proveedores', require('./proveedorRoutes'));
router.use('/clientes', require('./clienteRoutes'));
router.use('/empleados', require('./empleadoRoutes'));
router.use('/insumos', require('./insumoRoutes'));
router.use('/compras', require('./compraRoutes'));
router.use('/inventario', require('./inventarioRoutes'));
router.use('/ventas', require('./ventaRoutes'));
router.use('/pedidos', require('./pedidoRoutes'));
router.use('/abonos', require('./abonoRoutes'));
router.use('/produccion', require('./produccionRoutes'));
router.use('/documentos', require('./documentoRoutes'));
router.use('/seguridad', require('./seguridadRoutes')); // registro de eventos y acciones de seguridad

module.exports = router;
