const crearModelo = require('./crearModelo');

// Tabla minas. Las pruebas automáticas (memoria) arrancan con una mina; en la base real la crea esquema.js si no hay ninguna.
module.exports = crearModelo('minas', {
  idCampo: 'id_mina',
  semilla: [{ id_mina: 1, nombre: 'Mina principal', departamento: null, municipio: null, estado: 'ACTIVO' }],
});
