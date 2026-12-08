const env = require('../config/env');
const crearModelo = require('./crearModelo');

// Catálogo de tipos de documento de identificación (NIT, CC, CE...). Mismos códigos que la web.
const CATALOGO_BASE = [
  { codigo: 'NIT', nombre: 'NIT' },
  { codigo: 'CC', nombre: 'Cédula de ciudadanía' },
  { codigo: 'CE', nombre: 'Cédula de extranjería' },
  { codigo: 'TI', nombre: 'Tarjeta de identidad' },
  { codigo: 'PASAPORTE', nombre: 'Pasaporte' },
  { codigo: 'PEP', nombre: 'Permiso especial de permanencia' },
  { codigo: 'PPT', nombre: 'Permiso por protección temporal' },
  { codigo: 'EXTRANJERO', nombre: 'Documento extranjero / Tax ID' },
];

// Solo las pruebas automáticas (sin base de datos) usan esta semilla.
const semilla = env.DB_MODE === 'postgres' ? [] : CATALOGO_BASE.map((t, i) => ({ id_tipo_identificacion: i + 1, ...t }));

const modelo = crearModelo('tipos_identificacion', { idCampo: 'id_tipo_identificacion', semilla });
modelo.CATALOGO_BASE = CATALOGO_BASE;
module.exports = modelo;
