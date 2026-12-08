const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarServidor } = require('./helpers'); // primero: fija NODE_ENV=test antes de cargar el resto
const mailer = require('../src/utils/mailer');

// Se intercepta el envío de correos para leer el enlace que recibiría el usuario.
const enviados = [];
mailer.enviarCorreo = async (m) => { enviados.push(m); return { enviado: true }; };

let s;
let admin;
test.before(async () => {
  s = await iniciarServidor();
  admin = await s.loginAdmin();
});
test.after(() => s.cerrar());

const tokenDe = (mensaje) => mensaje.texto.match(/token=([a-f0-9]{64})/)[1];

test('olvidé mi contraseña: responde igual exista o no el correo, y solo manda correo al que existe', async () => {
  const existe = await s.api('POST', '/api/auth/olvide-contrasena', { cuerpo: { correo: 'Contador@mmmetalsgold.com' } });
  const noExiste = await s.api('POST', '/api/auth/olvide-contrasena', { cuerpo: { correo: 'nadie@nada.com' } });
  assert.equal(existe.status, 200);
  assert.deepEqual(existe.cuerpo, noExiste.cuerpo);
  assert.equal(enviados.length, 1);
  assert.equal(enviados[0].para, 'contador@mmmetalsgold.com');
  assert.equal((await s.api('POST', '/api/auth/olvide-contrasena', { cuerpo: { correo: 'malo' } })).status, 400);
});

test('el correo trae diseño (HTML con logo, botón y lema) y el enlace de texto sigue funcionando', () => {
  const m = enviados[0];
  assert.match(m.asunto, /Gold Metals App/);
  assert.match(m.html, /Hola, <strong>Contador<\/strong>/);
  assert.match(m.html, /Crear nueva contraseña/);
  assert.match(m.html, /Un sistema, toda tu operación/);
  assert.match(m.html, /Donde tu oro y tus materiales polimetálicos cobran forma/);
  assert.match(m.html, new RegExp(`href="[^"]*restablecer-clave\\?token=${tokenDe(m)}"`));
  assert.match(m.texto, /Un sistema, toda tu operación/);
  assert.equal(m.adjuntos.length, 1);
  assert.equal(m.adjuntos[0].cid, 'logo-goldmetals');
  assert.ok(m.html.includes('cid:logo-goldmetals'));
  assert.ok(require('node:fs').existsSync(m.adjuntos[0].path));
});

test('la pantalla del enlace pregunta de quién es: devuelve el nombre y NO gasta el enlace', async () => {
  const token = tokenDe(enviados[0]);
  const r = await s.api('POST', '/api/auth/verificar-enlace', { cuerpo: { token } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.cuerpo, { nombre: 'Contador' });
  assert.equal((await s.api('POST', '/api/auth/verificar-enlace', { cuerpo: { token } })).status, 200); // se puede consultar varias veces
  assert.equal((await s.api('POST', '/api/auth/verificar-enlace', { cuerpo: { token: 'a'.repeat(64) } })).status, 400);
  assert.equal((await s.api('POST', '/api/auth/verificar-enlace', { cuerpo: { token: 'corto' } })).status, 400);
  assert.equal((await s.api('POST', '/api/auth/verificar-enlace', { cuerpo: {} })).status, 400);
});

test('el enlace cambia la contraseña una sola vez y la vieja deja de servir', async () => {
  const token = tokenDe(enviados[0]);
  const corta = await s.api('POST', '/api/auth/restablecer-contrasena', { cuerpo: { token, contrasena: '123' } });
  assert.equal(corta.status, 400);

  const ok = await s.api('POST', '/api/auth/restablecer-contrasena', { cuerpo: { token, contrasena: 'NuevaClave2026' } });
  assert.equal(ok.status, 200);
  assert.equal((await s.api('POST', '/api/auth/login', { cuerpo: { correo: 'contador@mmmetalsgold.com', contrasena: 'Contador12345' } })).status, 401);
  assert.equal((await s.api('POST', '/api/auth/login', { cuerpo: { correo: 'contador@mmmetalsgold.com', contrasena: 'NuevaClave2026' } })).status, 200);

  const otraVez = await s.api('POST', '/api/auth/restablecer-contrasena', { cuerpo: { token, contrasena: 'OtraClave2026' } });
  assert.equal(otraVez.status, 400);
  assert.equal((await s.api('POST', '/api/auth/verificar-enlace', { cuerpo: { token } })).status, 400); // ya usado
  const inventado = await s.api('POST', '/api/auth/restablecer-contrasena', { cuerpo: { token: 'a'.repeat(64), contrasena: 'OtraClave2026' } });
  assert.equal(inventado.status, 400);
});

test('el administrador puede ponerle contraseña a otro usuario, y la cuenta principal solo la cambia su dueño', async () => {
  const usuarios = (await s.api('GET', '/api/usuarios', { token: admin })).cuerpo;
  const abogado = usuarios.find((u) => u.correo === 'abogado@mmmetalsgold.com');
  const principal = usuarios.find((u) => u.correo === 'admin@mmmetalsgold.com');

  const r = await s.api('POST', `/api/usuarios/${abogado.id_usuario}/restablecer-contrasena`, { token: admin, cuerpo: { contrasena: 'ClaveTemporal1' } });
  assert.equal(r.status, 200);
  assert.equal((await s.api('POST', '/api/auth/login', { cuerpo: { correo: 'abogado@mmmetalsgold.com', contrasena: 'ClaveTemporal1' } })).status, 200);

  assert.equal((await s.api('POST', '/api/usuarios/999/restablecer-contrasena', { token: admin, cuerpo: { contrasena: 'ClaveTemporal1' } })).status, 404);
  assert.equal((await s.api('POST', `/api/usuarios/${abogado.id_usuario}/restablecer-contrasena`, { cuerpo: { contrasena: 'ClaveTemporal1' } })).status, 401);

  const contador = await s.loginComo({ correo: 'contador@mmmetalsgold.com', contrasena: 'NuevaClave2026' });
  assert.equal((await s.api('POST', `/api/usuarios/${abogado.id_usuario}/restablecer-contrasena`, { token: contador, cuerpo: { contrasena: 'ClaveTemporal1' } })).status, 403);
  // El administrador sí puede cambiar la suya.
  assert.equal((await s.api('POST', `/api/usuarios/${principal.id_usuario}/restablecer-contrasena`, { token: admin, cuerpo: { contrasena: 'AdminNueva2026' } })).status, 200);
});
