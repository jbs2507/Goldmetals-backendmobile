// Modelos del sistema. Cada uno trabaja sobre su tabla de PostgreSQL (ver crearModelo.js).
// MemoryModel es solo el doble que usan las pruebas automáticas.
module.exports = {
  PgModel: require('./PgModel'),
  MemoryModel: require('./MemoryModel'),
  Usuario: require('./Usuario'),
  Rol: require('./Rol'),
  Modulo: require('./Modulo'),
  Privilegio: require('./Privilegio'),
  DatoSensible: require('./DatoSensible'),
  RolPermiso: require('./RolPermiso'),
  RolDatoSensible: require('./RolDatoSensible'),
  UsuarioRol: require('./UsuarioRol'),
};
