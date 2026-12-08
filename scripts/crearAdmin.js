// Prepara la base y deja listo al ADMINISTRADOR PRINCIPAL con el correo y la contraseña que tú elijas.
//
//   npm run crear-admin
//
// Te pide, en la consola: el correo, el nombre y la contraseña (dos veces; no se ve lo que escribes).
//  - Si cambias el correo, la cuenta del administrador actual pasa a tener el correo nuevo (es la misma cuenta).
//  - Guarda el correo nuevo en el .env (ADMIN_EMAIL) para que el sistema lo reconozca como administrador principal.
//  - Se cierran las sesiones abiertas de esa cuenta.
//
// También sirve sin preguntas (por ejemplo en un servidor):
//   macOS/Linux:  ADMIN_NUEVO_CORREO=correo@empresa.com ADMIN_PASSWORD=MiClave2026 npm run crear-admin
//   PowerShell:   $env:ADMIN_NUEVO_CORREO="correo@empresa.com"; $env:ADMIN_PASSWORD="MiClave2026"; npm run crear-admin
// (ADMIN_EMAIL es el correo que el sistema reconoce HOY como administrador principal; el script lo actualiza solo.)
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const env = require('../src/config/env');
const db = require('../src/config/db');
const { correoAdminPrincipal } = require('../src/config/auth');
const { Errores, validarCorreo, validarContrasena, validarNombre } = require('../src/validators/campos');
const { configurarAdminPrincipal } = require('../src/services/adminPrincipalService');
const { asegurarEsquemaSeguridad } = require('../src/config/esquemaSeguridad');

// Una sola interfaz de lectura para todas las preguntas (con varias, se pierden las líneas que llegan juntas).
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) });
const escribirOriginal = rl._writeToOutput.bind(rl);
let ocultando = false;
rl._writeToOutput = (t) => { if (!ocultando) escribirOriginal(t); };
const lineas = [];
const pendientes = [];
let cerrada = false;
rl.on('line', (l) => (pendientes.length ? pendientes.shift()(l) : lineas.push(l)));
rl.on('close', () => { cerrada = true; while (pendientes.length) pendientes.shift()(''); });

/** Hace una pregunta. Con ocultar=true no se muestra lo que se escribe (contraseñas). */
function preguntar(texto, ocultar = false) {
  rl.setPrompt(texto);
  rl.prompt();
  ocultando = ocultar;
  return new Promise((ok) => {
    const entregar = (l) => { ocultando = false; if (ocultar) process.stdout.write('\n'); ok(l); };
    if (lineas.length) entregar(lineas.shift());
    else if (cerrada) entregar('');
    else pendientes.push(entregar);
  });
}

/** Pone ADMIN_EMAIL=... en el .env (lo cambia si ya está, lo agrega si no). Respeta los saltos de línea de Windows. */
function guardarEnEnv(correo) {
  const archivo = path.resolve(__dirname, '../.env');
  if (!fs.existsSync(archivo)) return false;
  const texto = fs.readFileSync(archivo, 'utf8');
  const salto = texto.includes('\r\n') ? '\r\n' : '\n';
  const linea = `ADMIN_EMAIL=${correo}`;
  const nuevo = /^ADMIN_EMAIL=.*$/m.test(texto)
    ? texto.replace(/^ADMIN_EMAIL=.*$/m, linea)
    : `${texto.replace(/\s*$/, '')}${salto}${salto}# Correo del administrador principal (lo fija npm run crear-admin)${salto}${linea}${salto}`;
  fs.writeFileSync(archivo, nuevo, 'utf8');
  return true;
}

async function main() {
  const interactivo = !process.env.ADMIN_PASSWORD;
  await db.conectar();
  await asegurarEsquemaSeguridad(); // columnas de seguridad (bloqueo de cuenta...) que este script también limpia

  // 1) Catálogos y ajustes de seguridad (idempotente): roles, módulos, privilegios, permisos.
  const archivo = path.resolve(__dirname, '../db/02_ajustes_y_datos_iniciales.sql');
  const sql = fs.readFileSync(archivo, 'utf8').replace('SET search_path TO public;', `SET search_path TO ${env.DB_SCHEMA};`);
  await db.query(sql);
  console.log('[ok] Catálogos y ajustes cargados (roles, módulos, privilegios, permisos).\n');

  // 2) Datos del administrador
  const e = new Errores();
  let correoEscrito = process.env.ADMIN_NUEVO_CORREO;
  if (!correoEscrito && interactivo) correoEscrito = (await preguntar(`Correo del administrador [${correoAdminPrincipal}]: `)).trim();
  const correo = validarCorreo(e, correoEscrito || correoAdminPrincipal);

  let nombre = '';
  if (interactivo) {
    nombre = (await preguntar('Nombre completo (Enter = dejar el actual o "Administrador"): ')).trim();
    if (nombre) nombre = validarNombre(e, nombre);
  }

  let contrasena = process.env.ADMIN_PASSWORD;
  if (!contrasena) {
    contrasena = await preguntar('Contraseña nueva (mínimo 8 caracteres, con letras y números): ', true);
    const repetida = await preguntar('Repite la contraseña: ', true);
    if (contrasena !== repetida) throw new Error('Las contraseñas no coinciden. No se cambió nada.');
  }
  validarContrasena(e, contrasena);
  if (e.lista.length) throw new Error(e.lista.map((x) => x.mensaje).join('. ') + '. No se cambió nada.');

  // 3) Crear o actualizar. El "anterior" es el administrador principal que el sistema reconoce hoy.
  const { accion } = await configurarAdminPrincipal({ correo, nombre, contrasena, correoAnterior: correoAdminPrincipal });
  const mensajes = {
    actualizado: `Se actualizó la contraseña de ${correo}.`,
    renombrado: `El administrador ${correoAdminPrincipal} ahora es ${correo}, con la contraseña nueva.`,
    creado: `Administrador creado: ${correo}.`,
  };
  console.log(`[ok] ${mensajes[accion]}`);
  console.log('[ok] Las sesiones abiertas de esa cuenta se cerraron.');

  // 4) Que el sistema reconozca el correo nuevo como el del administrador principal.
  if (correo !== correoAdminPrincipal || !process.env.ADMIN_EMAIL) {
    if (guardarEnEnv(correo)) console.log(`[ok] Se guardó ADMIN_EMAIL=${correo} en backend/.env`);
    else console.log(`[aviso] No encontré backend/.env. Agrega esta línea donde configures el servidor:  ADMIN_EMAIL=${correo}`);
  }
  console.log('\nListo. Reinicia el backend (npm run dev) y entra con ese correo y esa contraseña.');
  console.log('Si el backend está publicado en un hosting, pon también ADMIN_EMAIL=' + correo + ' en sus variables de entorno.');
}

main()
  .catch((err) => { console.error('[error]', err.message); process.exitCode = 1; })
  .finally(() => { rl.close(); return db.desconectar(); });
