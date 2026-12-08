const express = require('express');
const { autenticar } = require('../middlewares/authMiddleware');
const asyncHandler = require('../utils/asyncHandler');
const ctrl = require('../controllers/documentoController');
const { MAX_BYTES } = require('../services/documentoService');

const router = express.Router();
const h = asyncHandler;

router.use(autenticar);

// Los permisos dependen del dueño del documento (proveedores, clientes...): los revisa el controller.
router.get('/', h(ctrl.listar));
// El cuerpo es el PDF crudo: así no hace falta ninguna librería extra para recibir archivos.
router.post('/', express.raw({ type: 'application/pdf', limit: MAX_BYTES }), h(ctrl.subir));
router.get('/reutilizables', h(ctrl.reutilizables));
router.post('/copiar', h(ctrl.copiar));
router.get('/:id/archivo', h(ctrl.archivo));
router.delete('/:id', h(ctrl.eliminar));

module.exports = router;
