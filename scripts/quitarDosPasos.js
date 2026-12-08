// Quita la verificación en dos pasos de una cuenta (por ejemplo, si la persona perdió su teléfono y sus códigos de respaldo).
// También sirve si cambiaste CLAVE_CIFRADO y el código de la app ya no se puede leer.
//   npm run quitar-2fa -- correo@empresa.com
const db = require('../src/config/db');
const env = require('../src/config/env');
const Usuario = require('../src/models/Usuario');
const { ci } = require('../src/models/criterios');
const dosPasos = require('../src/services/dosPasosService');
const seguridad = require('../src/services/seguridadService');
const { asegurarEsquemaSeguridad } = require('../src/config/esquemaSeguridad');

async function main() {
  const correo = String(process.argv[2] || '').trim();
  if (!correo) throw new Error('Escribe el correo: npm run quitar-2fa -- correo@empresa.com');
  await db.conectar();
  await asegurarEsquemaSeguridad();
  const usuario = await Usuario.findOne({ correo: ci(correo) });
  if (!usuario) throw new Error(`No existe ningún usuario con el correo ${correo}`);
  const r = await dosPasos.quitar(usuario.id_usuario);
  await seguridad.vaciar();
  console.log(`✔ ${r.mensaje} (base: ${env.DB_HOST})`);
}

main()
  .catch((e) => { console.error(`✖ ${e.message}`); process.exitCode = 1; })
  .finally(() => db.desconectar());
