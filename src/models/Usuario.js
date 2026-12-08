const env = require('../config/env');
const crearModelo = require('./crearModelo');
const { hashPasswordSync } = require('../utils/passwordUtils');

// Tabla usuarios. contrasena guarda el HASH, nunca el texto.
// Usuarios de prueba: SOLO para las pruebas automáticas (nunca existen en la base real).
const ahora = new Date().toISOString();
const base = { estado: 'ACTIVO', intentos_fallidos: 0, ultimo_acceso: null, fecha_creacion: ahora };
const semilla = env.DB_MODE === 'postgres' ? [] : [
  { id_usuario: 1, correo: 'admin@mmmetalsgold.com', nombre_completo: 'Administrador', telefono: '3001234567', contrasena: hashPasswordSync('Admin12345'), ...base },
  { id_usuario: 2, correo: 'contador@mmmetalsgold.com', nombre_completo: 'Contador', telefono: '3012345678', contrasena: hashPasswordSync('Contador12345'), ...base },
  { id_usuario: 3, correo: 'abogado@mmmetalsgold.com', nombre_completo: 'Abogado', telefono: '3023456789', contrasena: hashPasswordSync('Abogado12345'), ...base },
];

module.exports = crearModelo('usuarios', { idCampo: 'id_usuario', semilla });
