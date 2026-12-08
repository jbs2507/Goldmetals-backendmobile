const env = require('./env');

// Configuración de autenticación y reglas de cuentas.
module.exports = {
  jwtSecret: env.JWT_SECRET,
  jwtExpiresIn: env.JWT_EXPIRES_IN,
  jwtExpiresInRecordar: env.JWT_EXPIRES_IN_RECORDAR,
  // Costo del hash de contraseñas (en pruebas se baja para que corran rápido)
  saltRounds: env.NODE_ENV === 'test' ? 4 : 10,
  // bcrypt solo usa los primeros 72 bytes de la contraseña
  maxBytesContrasena: 72,
  rolAdmin: 'Administrador',
  correoAdminPrincipal: env.ADMIN_EMAIL,
};
