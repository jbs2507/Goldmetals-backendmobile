const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarServidor } = require('./helpers'); // primero: fija NODE_ENV=test
const mailer = require('../src/utils/mailer');
const { firmarToken, verificarToken } = require('../src/utils/jwtUtils');

const enviados = [];
mailer.enviarCorreo = async (m) => { enviados.push(m); return { enviado: true }; };

let s;
let admin;
test.before(async () => {
  s = await iniciarServidor();
  admin = await s.loginAdmin();
});
test.after(() => s.cerrar());

const login = async (correo, contrasena, recordarme = false) =>
  (await s.api('POST', '/api/auth/login', { cuerpo: { correo, contrasena, recordarme } })).cuerpo.token;
const yo = (token) => s.api('GET', '/api/auth/me', { token });

test('un token sin la huella de la contraseña no sirve', async () => {
  const sinHuella = firmarToken({ sub: 1, rol: 'Administrador' });
  assert.equal((await yo(sinHuella)).status, 401);
});

test('al cambiar su contraseña, las demás sesiones se cierran y esta sigue con un token nuevo del mismo vencimiento', async () => {
  const pc = await login('contador@mmmetalsgold.com', 'Contador12345', true);
  const celular = await login('contador@mmmetalsgold.com', 'Contador12345');
  assert.equal((await yo(pc)).status, 200);
  assert.equal((await yo(celular)).status, 200);

  const r = await s.api('POST', '/api/auth/cambiar-contrasena', { token: pc, cuerpo: { contrasena_actual: 'Contador12345', contrasena_nueva: 'ClaveNueva2026' } });
  assert.equal(r.status, 200);
  assert.ok(r.cuerpo.token);

  assert.equal((await yo(pc)).status, 401); // el token viejo de este mismo equipo
  assert.equal((await yo(celular)).status, 401); // la sesión de otro dispositivo
  assert.equal((await yo(r.cuerpo.token)).status, 200); // el token nuevo sirve
  assert.equal(verificarToken(r.cuerpo.token).exp, verificarToken(pc).exp); // misma duración que la sesión original
  assert.equal((await s.api('POST', '/api/auth/login', { cuerpo: { correo: 'contador@mmmetalsgold.com', contrasena: 'ClaveNueva2026' } })).status, 200);
});

test('al recuperar la contraseña por correo se cierran todas las sesiones', async () => {
  const abierta = await login('abogado@mmmetalsgold.com', 'Abogado12345');
  assert.equal((await yo(abierta)).status, 200);

  await s.api('POST', '/api/auth/olvide-contrasena', { cuerpo: { correo: 'abogado@mmmetalsgold.com' } });
  const token = enviados.at(-1).texto.match(/token=([a-f0-9]{64})/)[1];
  assert.equal((await s.api('POST', '/api/auth/restablecer-contrasena', { cuerpo: { token, contrasena: 'Recuperada2026' } })).status, 200);

  assert.equal((await yo(abierta)).status, 401);
  assert.equal((await yo(await login('abogado@mmmetalsgold.com', 'Recuperada2026'))).status, 200);
});

test('cuando el administrador le restablece la contraseña a alguien, esa persona pierde sus sesiones', async () => {
  const usuarios = (await s.api('GET', '/api/usuarios', { token: admin })).cuerpo;
  const contador = usuarios.find((u) => u.correo === 'contador@mmmetalsgold.com');
  const abierta = await login('contador@mmmetalsgold.com', 'ClaveNueva2026');
  assert.equal((await yo(abierta)).status, 200);

  const r = await s.api('POST', `/api/usuarios/${contador.id_usuario}/restablecer-contrasena`, { token: admin, cuerpo: { contrasena: 'Temporal2026' } });
  assert.equal(r.status, 200);
  assert.equal(r.cuerpo.token, undefined); // no es su propia cuenta: no se le da token
  assert.equal((await yo(abierta)).status, 401);
  assert.equal((await yo(admin)).status, 200); // la sesión del administrador no se afecta
});

test('si el administrador se restablece a sí mismo, conserva su sesión con un token nuevo', async () => {
  const usuarios = (await s.api('GET', '/api/usuarios', { token: admin })).cuerpo;
  const yoAdmin = usuarios.find((u) => u.correo === 'admin@mmmetalsgold.com');
  const r = await s.api('POST', `/api/usuarios/${yoAdmin.id_usuario}/restablecer-contrasena`, { token: admin, cuerpo: { contrasena: 'AdminNueva2026' } });
  assert.equal(r.status, 200);
  assert.equal((await yo(admin)).status, 401);
  assert.equal((await yo(r.cuerpo.token)).status, 200);
});
