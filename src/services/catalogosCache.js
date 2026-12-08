const Acopio = require('../models/Acopio');
const Insumo = require('../models/Insumo');
const crearCacheRefrescante = require('../utils/cacheRefrescante');
const { CATALOGOS_CACHE_MS } = require('../config/env');

// Acopios e insumos casi no cambian: se guardan en memoria y se renuevan por detrás (en pruebas, apagado).
// Quien los modifica (nuevo acopio, nuevo material...) llama a limpiar() para que se vea al instante.
module.exports = {
  cacheAcopios: crearCacheRefrescante(() => Acopio.findAll(), CATALOGOS_CACHE_MS),
  cacheInsumos: crearCacheRefrescante(() => Insumo.findAll(), CATALOGOS_CACHE_MS),
};
