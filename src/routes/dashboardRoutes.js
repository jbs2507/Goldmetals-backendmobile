const express = require('express');
const ctrl = require('../controllers/dashboardController');
const { autenticar } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisoMiddleware');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

router.use(autenticar);
router.get('/resumen', requierePermiso('dashboard', 'ver'), asyncHandler(ctrl.resumen));

module.exports = router;
