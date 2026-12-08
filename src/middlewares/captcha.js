// CAPTCHA con Cloudflare Turnstile (gratis, sin molestar: casi nunca se ve). Solo funciona si defines TURNSTILE_SECRET en el .env;
// sin esa variable este middleware no hace nada. La web manda el resultado del desafío en el campo "captcha" del cuerpo.
//  - Un desafío inválido o ausente responde 400 (CAPTCHA_INVALIDO) y no cuenta como intento de contraseña.
//  - Si Cloudflare no responde (red caída), se deja pasar: los demás límites siguen protegiendo, y así un fallo ajeno no te deja sin entrar.
//  - En el login, el segundo paso (código de la app autenticadora) no lo vuelve a pedir: el desafío ya se resolvió con la contraseña.
const env = require('../config/env');
const { ValidationError } = require('../errors');
const { ipDe } = require('../utils/limitador');

const URL_VERIFICAR = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const ESPERA_MS = 5000;

const falla = () => {
  const e = new ValidationError('No pudimos comprobar que eres una persona. Recarga la página e intenta de nuevo.', [{ campo: 'captcha', mensaje: 'Desafío de seguridad no superado' }]);
  e.codigo = 'CAPTCHA_INVALIDO';
  return e;
};

async function exigirCaptcha(req, res, next) {
  if (!env.TURNSTILE_SECRET) return next();
  const cuerpo = req.body || {};
  if (typeof cuerpo.codigo_2fa === 'string' && cuerpo.codigo_2fa.trim()) return next(); // segundo paso del login
  const respuesta = typeof cuerpo.captcha === 'string' ? cuerpo.captcha : '';
  if (!respuesta || respuesta.length > 4096) return next(falla());

  try {
    const r = await fetch(URL_VERIFICAR, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: respuesta, remoteip: ipDe(req) }),
      signal: AbortSignal.timeout(ESPERA_MS),
    });
    const datos = await r.json();
    return datos && datos.success === true ? next() : next(falla());
  } catch (e) {
    console.error('[captcha] No se pudo consultar a Cloudflare (se deja pasar):', e.message);
    return next();
  }
}

module.exports = { exigirCaptcha };
