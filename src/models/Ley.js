const crearModelo = require('./crearModelo');

// Tabla leyes: las leyes del oro (24k, 22k, 18k...) con su precio unitario. En la base real las crea esquema.js al arrancar
// (con las leyes de siempre y un precio inicial de referencia, que se actualiza con el mercado desde el módulo Leyes). Las pruebas (memoria) arrancan con las mismas.
const NOMBRES_BASE = ['24k', '22k', '21k', '18k', '14k', '10k'];
// Precio inicial de referencia (COP por gramo): 24k ≈ 430.000 y las demás proporcionales a su pureza.
const PRECIOS_BASE = { '24k': 430000, '22k': 394167, '21k': 376250, '18k': 322500, '14k': 250833, '10k': 179167 };

module.exports = crearModelo('leyes', {
  idCampo: 'id_ley',
  semilla: NOMBRES_BASE.map((nombre, i) => ({ id_ley: i + 1, nombre, precio_unitario: PRECIOS_BASE[nombre], estado: 'ACTIVO' })),
});
module.exports.NOMBRES_BASE = NOMBRES_BASE;
