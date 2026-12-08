const express = require('express');
const crearRutas = require('./crudRoutes');

// Módulo "Minas y acopios": un solo módulo (permiso "minas") con dos recursos.
//   /api/minas/...           las minas      (GET /, /resumen, /exportar, /:id; POST; PUT; PATCH /:id/estado; DELETE)
//   /api/minas/acopios/...   los acopios    (lo mismo; ?id_mina= filtra por mina)
// Los acopios se montan primero para que "acopios" no se tome como el id de una mina.
const router = express.Router();
router.use('/acopios', crearRutas('minas', require('../controllers/acopioController')));
router.use('/', crearRutas('minas', require('../controllers/minaController')));

module.exports = router;
