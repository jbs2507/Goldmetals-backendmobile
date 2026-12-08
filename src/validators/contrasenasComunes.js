// Contraseñas que cumplen la regla (8 caracteres, letra y número) pero están en todas las listas de claves que prueban los atacantes.
// Se comparan sin mayúsculas ni tildes. No es una lista exhaustiva: solo las más usadas, más las típicas de esta empresa.
const COMUNES = new Set([
  'password1', 'password12', 'password123', 'password1234', 'password12345', 'passw0rd1', 'p4ssword1',
  'contrasena1', 'contrasena12', 'contrasena123', 'contrasena1234', 'contrasena2024', 'contrasena2025', 'contrasena2026',
  '12345678a', 'a12345678', '123456789a', 'a123456789', '1234567a', 'abc123456', 'abc1234567', 'abc12345', 'abcd12345',
  'qwerty123', 'qwerty1234', 'qwerty12345', 'qwertyuiop1', 'q1w2e3r4', '1q2w3e4r', '1q2w3e4r5t', 'zaq12wsx', 'asdf1234', 'asdfghjkl1', 'zxcvbnm123',
  'iloveyou1', 'iloveyou12', 'teamo1234', 'teamo12345', 'tequiero1', 'te_quiero1', 'mipassword1', 'mipassword123',
  'admin1234', 'admin123456', 'administrador1', 'administrador123', 'usuario123', 'usuario1234', 'bienvenido1', 'bienvenido123', 'welcome123', 'letmein123',
  'colombia1', 'colombia123', 'colombia1234', 'colombia2024', 'colombia2025', 'colombia2026', 'medellin123', 'medellin2026', 'bogota123', 'bogota2026', 'antioquia1', 'antioquia123',
  'goldmetals1', 'goldmetals123', 'goldmetals2026', 'gold12345', 'gold123456', 'oro123456', 'oro12345', 'mmmetals123', 'mmmetals2026',
  'enero2026', 'febrero2026', 'marzo2026', 'abril2026', 'mayo2026', 'junio2026', 'julio2026', 'agosto2026', 'septiembre2026', 'octubre2026', 'noviembre2026', 'diciembre2026',
]);

const normalizar = (v) => String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const esContrasenaComun = (valor) => COMUNES.has(normalizar(valor));

module.exports = { esContrasenaComun };
