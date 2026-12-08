const bcrypt = require('bcryptjs');
const { saltRounds } = require('../config/auth');

/** Hash de la contraseña (nunca se guarda la contraseña en texto plano). */
const hashPassword = (plano) => bcrypt.hash(plano, saltRounds);
const hashPasswordSync = (plano) => bcrypt.hashSync(plano, saltRounds);

/** ¿La contraseña escrita coincide con el hash guardado? */
const compararPassword = (plano, hash) => bcrypt.compare(plano, hash);

module.exports = { hashPassword, hashPasswordSync, compararPassword };
