const crearModelo = require('./crearModelo');

// Tabla acopios (cada uno pertenece a una mina). Misma regla que Mina para el arranque.
module.exports = crearModelo('acopios', {
  idCampo: 'id_acopio',
  semilla: [
    { id_acopio: 1, id_mina: 1, nombre: 'Acopio principal', direccion: null, estado: 'ACTIVO' },
    { id_acopio: 2, id_mina: 1, nombre: 'Acopio secundario', direccion: null, estado: 'ACTIVO' },
  ],
});
