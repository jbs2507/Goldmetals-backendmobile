const env = require('../config/env');

/** Dirección de la web (sin "/" al final). Se usa para armar los enlaces de los correos. */
const urlWeb = () => String(process.env.WEB_URL || env.CORS_ORIGIN[0] || 'http://localhost:5173').replace(/\/+$/, '');

module.exports = urlWeb;
