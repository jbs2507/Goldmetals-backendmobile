const express = require('express');
const crearRutas = require('./crudRoutes');
const { requierePermiso } = require('../middlewares/permisoMiddleware');
const asyncHandler = require('../utils/asyncHandler');
const contratos = require('../controllers/contratoController');
const { MAX_BYTES } = require('../services/documentoService');

const router = crearRutas('clientes', require('../controllers/clienteController'));
const h = asyncHandler;

// Contrato de colaboración del cliente (ya pasaron por autenticar, que crudRoutes aplica a todo el router).
// Generar, marcar en notaría y subir el firmado son cambios del cliente ("editar"); bajar el archivo exige "descargar".
router.get('/:id/contratos', requierePermiso('clientes', 'ver'), h(contratos.listar));
router.post('/:id/contratos', requierePermiso('clientes', 'editar'), h(contratos.generar));
router.get('/:id/contratos/:idContrato/archivo', requierePermiso('clientes', 'descargar'), h(contratos.archivo));
router.patch('/:id/contratos/:idContrato/notaria', requierePermiso('clientes', 'editar'), h(contratos.marcarEnNotaria));
router.post('/:id/contratos/:idContrato/firmado', requierePermiso('clientes', 'editar'), express.raw({ type: 'application/pdf', limit: MAX_BYTES }), h(contratos.subirFirmado));

module.exports = router;
