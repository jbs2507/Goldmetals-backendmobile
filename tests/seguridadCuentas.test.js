const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarServidor } = require('./helpers'); // fija NODE_ENV=test
const env = require('../src/config/env');
const mailer = require('../src/utils/mailer');
const totp = require('../src/utils/totp');
const { cifrar, descifrar } = require('../src/utils/cifrado');
const { firmarToken, huellaContrasena } = require('../src/utils/jwtUtils');
const Usuario = require('../src/models/Usuario');
const seguridad = require('../src/services/seguridadService');
const { esContrasenaComun } = require('../src/validators/contrasenasComunes');

const enviados = [];
mailer.enviarCorreo = async (m) => { enviados.push(m); return { enviado: true }; };

let s;
let admin;
test.before(async () => {
  s = await iniciarServidor();
  admin = await s.loginAdmin();
});
test.after(() => s.cerrar());

const login = (correo, contrasena, extra = {}, agente = 'Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537') =>
  fetch(`${s.base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': agente },
    body: JSON.stringify({ correo, contrasena, ...extra }),
  }).then(async (r) => ({ status: r.status, cuerpo: await r.json().catch(() => null) }));

const eventosDe = async (tipo, correo) => {
  await seguridad.vaciar();
  return (await s.api('GET', `/api/seguridad/eventos?tipo=${tipo}&correo=${encodeURIComponent(correo)}`, { token: admin })).cuerpo;
};

// ---------- Utilidades ----------
test('TOTP: coincide con el vector de prueba oficial (RFC 6238) y rechaza códigos malos', () => {
  const secreto = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // "12345678901234567890"
  assert.equal(totp.codigoDe(secreto, 1), '287082'); // t = 59 s
  assert.equal(totp.verificar(secreto, '287082', 59 * 1000), 1);
  assert.equal(totp.verificar(secreto, '287083', 59 * 1000), null);
  assert.equal(totp.verificar(secreto, 'abcdef', 59 * 1000), null);
  assert.match(totp.generarSecreto(), /^[A-Z2-7]{32}$/);
});

test('cifrado: ida y vuelta, y un dato alterado no se puede leer', () => {
  const c = cifrar('SECRETO123');
  assert.notEqual(c, 'SECRETO123');
  assert.equal(descifrar(c), 'SECRETO123');
  const partes = c.split(':');
  partes[3] = (partes[3][0] === 'A' ? 'B' : 'A') + partes[3].slice(1); // se altera un dato cifrado
  assert.equal(descifrar(partes.join(':')), null);
  assert.equal(descifrar('basura'), null);
});

test('contraseñas comunes: se detectan sin importar mayúsculas ni tildes, y las normales pasan', () => {
  assert.ok(esContrasenaComun('Password123'));
  assert.ok(esContrasenaComun('Contraseña1'.replace('ñ', 'n')));
  assert.ok(esContrasenaComun('COLOMBIA2026'));
  assert.ok(!esContrasenaComun('Tr0mpeta-Azul-77'));
});

test('al crear un usuario no se acepta una contraseña de las más comunes', async () => {
  const r = await s.api('POST', '/api/usuarios', { token: admin, cuerpo: { nombre_completo: 'Prueba Comun', correo: 'comun@mmmetalsgold.com', telefono: '3001112222', contrasena: 'Password123', rol: 'Contador' } });
  assert.equal(r.status, 400);
  assert.match(JSON.stringify(r.cuerpo), /demasiado común/);
});

// ---------- Bloqueo de cuenta en la base ----------
test('cuenta: tras 10 fallos seguidos se bloquea (aunque luego acierte) y al vencer el bloqueo vuelve a entrar', async () => {
  for (let i = 0; i < 9; i += 1) assert.equal((await login('contador@mmmetalsgold.com', 'incorrecta1')).status, 401);
  assert.equal((await login('contador@mmmetalsgold.com', 'incorrecta1')).status, 401); // el 10.º activa el bloqueo
  const r = await login('contador@mmmetalsgold.com', 'Contador12345');
  assert.equal(r.status, 429);
  assert.match(r.cuerpo.error.mensaje, /cuenta está bloqueada/);
  assert.equal((await login('abogado@mmmetalsgold.com', 'Abogado12345')).status, 200); // otra cuenta no se afecta

  assert.equal((await eventosDe('CUENTA_BLOQUEADA', 'contador@mmmetalsgold.com')).length, 1);

  const u = await Usuario.findOne({ correo: 'contador@mmmetalsgold.com' });
  await Usuario.update(u.id_usuario, { bloqueado_hasta: new Date(Date.now() - 1000).toISOString() }); // (se simula que pasaron los minutos)
  assert.equal((await login('contador@mmmetalsgold.com', 'Contador12345')).status, 200);
  assert.equal((await Usuario.findById(u.id_usuario)).bloqueado_hasta, null);
});

// ---------- Registro de eventos ----------
test('registro: los ingresos y fallos quedan guardados; solo un Administrador puede verlos', async () => {
  await login('abogado@mmmetalsgold.com', 'mala-clave-1');
  const fallidos = await eventosDe('LOGIN_FALLIDO', 'abogado@mmmetalsgold.com');
  assert.ok(fallidos.length >= 1);
  assert.equal(fallidos[0].ip, '127.0.0.1');
  assert.match(fallidos[0].agente, /Chrome/);
  assert.ok((await eventosDe('LOGIN_OK', 'abogado@mmmetalsgold.com')).length >= 1);

  const contador = (await login('contador@mmmetalsgold.com', 'Contador12345')).cuerpo.token;
  assert.equal((await s.api('GET', '/api/seguridad/eventos', { token: contador })).status, 403);
  assert.equal((await s.api('GET', '/api/seguridad/eventos')).status, 401);
});

test('registro: crear, cambiar de rol y eliminar usuarios, y editar roles, deja constancia', async () => {
  const c = await s.api('POST', '/api/usuarios', { token: admin, cuerpo: { nombre_completo: 'Nuevo Auditado', correo: 'auditado@mmmetalsgold.com', telefono: '3001112233', contrasena: 'Zafiro-Verde-91', rol: 'Contador' } });
  assert.equal(c.status, 201);
  assert.equal((await eventosDe('USUARIO_CREADO', 'admin@mmmetalsgold.com')).length, 1);
  assert.equal((await s.api('DELETE', `/api/usuarios/${c.cuerpo.id_usuario}`, { token: admin })).status, 204);
  assert.equal((await eventosDe('USUARIO_ELIMINADO', 'admin@mmmetalsgold.com')).length, 1);
});

// ---------- Aviso de dispositivo nuevo ----------
test('dispositivo nuevo: el primer ingreso no avisa; el mismo navegador tampoco; otro navegador sí', async () => {
  const avisos = () => enviados.filter((m) => /Nuevo inicio de sesión/.test(m.asunto) && m.para === 'abogado@mmmetalsgold.com');
  // (el abogado ya entró varias veces con Chrome en la prueba anterior)
  await seguridad.vaciar();
  const antes = avisos().length;
  await login('abogado@mmmetalsgold.com', 'Abogado12345'); // mismo Chrome de siempre
  await seguridad.vaciar();
  assert.equal(avisos().length, antes);

  await login('abogado@mmmetalsgold.com', 'Abogado12345', {}, 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Firefox/120.0');
  await seguridad.vaciar();
  assert.equal(avisos().length, antes + 1);
  const a = avisos().at(-1);
  assert.match(a.html, /Firefox en macOS/);
  assert.match(a.texto, /Si no fuiste tú/);

  await login('abogado@mmmetalsgold.com', 'Abogado12345', {}, 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Firefox/120.0'); // ya lo conoce
  await seguridad.vaciar();
  assert.equal(avisos().length, antes + 1);
});

// ---------- Cerrar todas las sesiones ----------
test('cerrar sesiones: todos los tokens viejos dejan de servir y el de quien lo pidió sigue con uno nuevo', async () => {
  const a = (await login('abogado@mmmetalsgold.com', 'Abogado12345')).cuerpo.token;
  const b = (await login('abogado@mmmetalsgold.com', 'Abogado12345')).cuerpo.token;
  const r = await s.api('POST', '/api/auth/cerrar-sesiones', { token: a });
  assert.equal(r.status, 200);
  assert.ok(r.cuerpo.token);
  assert.equal((await s.api('GET', '/api/auth/me', { token: a })).status, 401);
  assert.equal((await s.api('GET', '/api/auth/me', { token: b })).status, 401);
  assert.equal((await s.api('GET', '/api/auth/me', { token: r.cuerpo.token })).status, 200);
  // y el nuevo login sigue funcionando
  const c = (await login('abogado@mmmetalsgold.com', 'Abogado12345')).cuerpo.token;
  assert.equal((await s.api('GET', '/api/auth/me', { token: c })).status, 200);
});

test('cerrar sesiones: los tokens emitidos antes de esta función (sin "sv") siguen sirviendo', async () => {
  const u = await Usuario.findOne({ correo: 'contador@mmmetalsgold.com' });
  const viejo = firmarToken({ sub: u.id_usuario, rol: 'Contador', pv: huellaContrasena(u.contrasena) });
  assert.equal((await s.api('GET', '/api/auth/me', { token: viejo })).status, 200);
});

test('un administrador cierra las sesiones de otra persona; sin permiso no puede', async () => {
  const objetivo = (await login('contador@mmmetalsgold.com', 'Contador12345')).cuerpo;
  const id = objetivo.usuario.id_usuario;
  const abogado = (await login('abogado@mmmetalsgold.com', 'Abogado12345')).cuerpo.token;
  assert.equal((await s.api('POST', `/api/seguridad/usuarios/${id}/cerrar-sesiones`, { token: abogado })).status, 403);

  const r = await s.api('POST', `/api/seguridad/usuarios/${id}/cerrar-sesiones`, { token: admin });
  assert.equal(r.status, 200);
  assert.equal(r.cuerpo.token, undefined); // no le da token al administrador: es la sesión de otra persona
  assert.equal((await s.api('GET', '/api/auth/me', { token: objetivo.token })).status, 401);
  assert.equal((await s.api('GET', '/api/auth/me', { token: admin })).status, 200); // la del administrador sigue
  assert.equal((await s.api('POST', '/api/seguridad/usuarios/99999/cerrar-sesiones', { token: admin })).status, 404);
});

// ---------- Verificación en dos pasos ----------
test('2FA: activar, entrar con código, usar códigos de respaldo y desactivar', async () => {
  const token = (await login('contador@mmmetalsgold.com', 'Contador12345')).cuerpo.token;
  const U = () => Usuario.findOne({ correo: 'contador@mmmetalsgold.com' });

  assert.deepEqual((await s.api('GET', '/api/auth/2fa', { token })).cuerpo, { activo: false, codigos_respaldo_restantes: 0 });

  // Pide la contraseña para empezar
  assert.equal((await s.api('POST', '/api/auth/2fa/iniciar', { token, cuerpo: { contrasena: 'incorrecta' } })).status, 400);
  const ini = await s.api('POST', '/api/auth/2fa/iniciar', { token, cuerpo: { contrasena: 'Contador12345' } });
  assert.equal(ini.status, 200);
  assert.match(ini.cuerpo.secreto, /^[A-Z2-7]{32}$/);
  assert.match(ini.cuerpo.uri, /^otpauth:\/\/totp\/GoldMetals:contador%40mmmetalsgold\.com\?secret=/);
  assert.notEqual((await U()).totp_secreto, ini.cuerpo.secreto); // en la base queda cifrado
  assert.equal(descifrar((await U()).totp_secreto), ini.cuerpo.secreto);

  // Un código malo no la activa; uno bueno sí
  assert.equal((await s.api('POST', '/api/auth/2fa/activar', { token, cuerpo: { codigo: '000000' } })).status, 400);
  const n = totp.contadorAhora();
  const act = await s.api('POST', '/api/auth/2fa/activar', { token, cuerpo: { codigo: totp.codigoDe(ini.cuerpo.secreto, n) } });
  assert.equal(act.status, 200);
  assert.equal(act.cuerpo.codigos_respaldo.length, 8);
  assert.match(act.cuerpo.codigos_respaldo[0], /^[A-Z2-7]{5}-[A-Z2-7]{5}$/);
  assert.deepEqual((await s.api('GET', '/api/auth/2fa', { token })).cuerpo, { activo: true, codigos_respaldo_restantes: 8 });
  assert.ok(!JSON.stringify((await U()).totp_recuperacion).includes(act.cuerpo.codigos_respaldo[0])); // solo se guarda su huella

  // Login: contraseña sola -> pide el código (202, sin token)
  const sinCodigo = await login('contador@mmmetalsgold.com', 'Contador12345');
  assert.equal(sinCodigo.status, 202);
  assert.deepEqual(sinCodigo.cuerpo, { requiere_2fa: true });
  // Código malo -> 401; el mismo código de la activación no se puede reutilizar
  assert.equal((await login('contador@mmmetalsgold.com', 'Contador12345', { codigo_2fa: '123456' })).status, 401);
  assert.equal((await login('contador@mmmetalsgold.com', 'Contador12345', { codigo_2fa: totp.codigoDe(ini.cuerpo.secreto, n) })).status, 401);
  // Código bueno del siguiente periodo -> entra
  const ok = await login('contador@mmmetalsgold.com', 'Contador12345', { codigo_2fa: totp.codigoDe(ini.cuerpo.secreto, n + 1) });
  assert.equal(ok.status, 200);
  assert.ok(ok.cuerpo.token);
  assert.equal(JSON.stringify(ok.cuerpo).includes('totp'), false); // la respuesta no filtra nada del 2FA
  // El mismo código no sirve dos veces
  assert.equal((await login('contador@mmmetalsgold.com', 'Contador12345', { codigo_2fa: totp.codigoDe(ini.cuerpo.secreto, n + 1) })).status, 401);

  // Código de respaldo: sirve una vez
  const [r1, r2] = act.cuerpo.codigos_respaldo;
  assert.equal((await login('contador@mmmetalsgold.com', 'Contador12345', { codigo_2fa: r1.toLowerCase() })).status, 200);
  assert.equal((await login('contador@mmmetalsgold.com', 'Contador12345', { codigo_2fa: r1 })).status, 401);
  assert.equal((await s.api('GET', '/api/auth/2fa', { token })).cuerpo.codigos_respaldo_restantes, 7);

  // Desactivar pide contraseña y código
  assert.equal((await s.api('POST', '/api/auth/2fa/desactivar', { token, cuerpo: { contrasena: 'incorrecta', codigo: r2 } })).status, 400);
  assert.equal((await s.api('POST', '/api/auth/2fa/desactivar', { token, cuerpo: { contrasena: 'Contador12345', codigo: '999999' } })).status, 400);
  assert.equal((await s.api('POST', '/api/auth/2fa/desactivar', { token, cuerpo: { contrasena: 'Contador12345', codigo: r2 } })).status, 200);
  assert.equal((await login('contador@mmmetalsgold.com', 'Contador12345')).status, 200); // vuelve a entrar sin código
  assert.equal((await U()).totp_secreto, null);

  assert.ok((await eventosDe('DOS_PASOS_ACTIVADO', 'contador@mmmetalsgold.com')).length >= 1);
  assert.ok((await eventosDe('DOS_PASOS_DESACTIVADO', 'contador@mmmetalsgold.com')).length >= 1);
});

test('2FA: un administrador la quita cuando alguien perdió su teléfono', async () => {
  const token = (await login('abogado@mmmetalsgold.com', 'Abogado12345')).cuerpo.token;
  const ini = await s.api('POST', '/api/auth/2fa/iniciar', { token, cuerpo: { contrasena: 'Abogado12345' } });
  await s.api('POST', '/api/auth/2fa/activar', { token, cuerpo: { codigo: totp.codigoDe(ini.cuerpo.secreto, totp.contadorAhora()) } });
  assert.equal((await login('abogado@mmmetalsgold.com', 'Abogado12345')).status, 202);

  const id = (await Usuario.findOne({ correo: 'abogado@mmmetalsgold.com' })).id_usuario;
  assert.equal((await s.api('POST', `/api/seguridad/usuarios/${id}/quitar-2fa`, { token })).status, 403); // sin permiso de usuarios
  assert.equal((await s.api('POST', `/api/seguridad/usuarios/${id}/quitar-2fa`, { token: admin })).status, 200);
  assert.equal((await login('abogado@mmmetalsgold.com', 'Abogado12345')).status, 200);
});

test('2FA: los códigos equivocados al entrar suman hacia el bloqueo de la cuenta', async () => {
  const token = (await login('contador@mmmetalsgold.com', 'Contador12345')).cuerpo.token;
  const ini = await s.api('POST', '/api/auth/2fa/iniciar', { token, cuerpo: { contrasena: 'Contador12345' } });
  await s.api('POST', '/api/auth/2fa/activar', { token, cuerpo: { codigo: totp.codigoDe(ini.cuerpo.secreto, totp.contadorAhora()) } });
  for (let i = 0; i < 10; i += 1) assert.equal((await login('contador@mmmetalsgold.com', 'Contador12345', { codigo_2fa: '000000' })).status, 401);
  assert.equal((await login('contador@mmmetalsgold.com', 'Contador12345', { codigo_2fa: totp.codigoDe(ini.cuerpo.secreto, totp.contadorAhora() + 1) })).status, 429);
});

// ---------- CAPTCHA ----------
test('captcha: apagado sin TURNSTILE_SECRET; encendido exige el desafío y lo valida con Cloudflare', async () => {
  assert.equal((await login('abogado@mmmetalsgold.com', 'Abogado12345')).status, 200); // apagado: normal

  const fetchOriginal = globalThis.fetch;
  const consultas = [];
  globalThis.fetch = async (url, opciones) => {
    if (!String(url).includes('challenges.cloudflare.com')) return fetchOriginal(url, opciones);
    const cuerpo = new URLSearchParams(opciones.body);
    consultas.push(cuerpo.get('response'));
    if (cuerpo.get('response') === 'se-cayo') throw new Error('sin red');
    return new Response(JSON.stringify({ success: cuerpo.get('response') === 'bueno' }), { status: 200 });
  };
  env.TURNSTILE_SECRET = 'secreto-de-prueba';
  try {
    const sin = await login('abogado@mmmetalsgold.com', 'Abogado12345');
    assert.equal(sin.status, 400);
    assert.equal(sin.cuerpo.error.codigo, 'CAPTCHA_INVALIDO');
    assert.equal((await login('abogado@mmmetalsgold.com', 'Abogado12345', { captcha: 'malo' })).status, 400);
    assert.equal((await login('abogado@mmmetalsgold.com', 'Abogado12345', { captcha: 'bueno' })).status, 200);
    assert.equal((await login('abogado@mmmetalsgold.com', 'Abogado12345', { captcha: 'se-cayo' })).status, 200); // Cloudflare caído: se deja pasar
    // "olvidé mi contraseña" también lo exige
    assert.equal((await s.api('POST', '/api/auth/olvide-contrasena', { cuerpo: { correo: 'abogado@mmmetalsgold.com' } })).status, 400);
    assert.equal((await s.api('POST', '/api/auth/olvide-contrasena', { cuerpo: { correo: 'abogado@mmmetalsgold.com', captcha: 'bueno' } })).status, 200);
    // el segundo paso del login no pide otro desafío
    const antes = consultas.length;
    await login('abogado@mmmetalsgold.com', 'Abogado12345', { codigo_2fa: '123456' });
    assert.equal(consultas.length, antes);
  } finally {
    env.TURNSTILE_SECRET = '';
    globalThis.fetch = fetchOriginal;
  }
});
