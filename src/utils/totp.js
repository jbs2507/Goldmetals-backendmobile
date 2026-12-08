// Códigos de verificación de 6 dígitos (TOTP, RFC 6238) compatibles con Google Authenticator, Microsoft Authenticator, Authy, etc.
// Sin paquetes extra: solo el módulo crypto de Node.
const crypto = require('node:crypto');

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const PASO_S = 30;
const DIGITOS = 6;

function aBase32(buf) {
  let bits = '';
  for (const b of buf) bits += b.toString(2).padStart(8, '0');
  let out = '';
  for (let i = 0; i < bits.length; i += 5) out += ALFABETO[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)];
  return out;
}

function deBase32(texto) {
  let bits = '';
  for (const c of String(texto).toUpperCase().replace(/[^A-Z2-7]/g, '')) bits += ALFABETO.indexOf(c).toString(2).padStart(5, '0');
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

/** Clave nueva (20 bytes al azar) en base32, que es lo que escribe o escanea la persona en su app. */
const generarSecreto = () => aBase32(crypto.randomBytes(20));

function codigoDe(secreto, contador) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(contador));
  const h = crypto.createHmac('sha1', deBase32(secreto)).update(msg).digest();
  const o = h[h.length - 1] & 0x0f;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 10 ** DIGITOS).padStart(DIGITOS, '0');
}

const contadorAhora = (ahoraMs = Date.now()) => Math.floor(ahoraMs / 1000 / PASO_S);

/**
 * ¿El código es correcto? Acepta el del momento y el anterior/siguiente (por relojes un poco desfasados).
 * Devuelve el contador que coincidió (para no dejar usar el mismo código dos veces) o null.
 */
function verificar(secreto, codigo, ahoraMs = Date.now()) {
  const limpio = String(codigo ?? '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(limpio)) return null;
  const base = contadorAhora(ahoraMs);
  for (const d of [0, -1, 1]) {
    const esperado = codigoDe(secreto, base + d);
    if (crypto.timingSafeEqual(Buffer.from(esperado), Buffer.from(limpio))) return base + d;
  }
  return null;
}

/** Dirección que lee la app autenticadora (la web la muestra como texto; también sirve para generar un QR). */
const uriOtpauth = ({ secreto, correo, emisor = 'GoldMetals' }) =>
  `otpauth://totp/${encodeURIComponent(emisor)}:${encodeURIComponent(correo)}?secret=${secreto}&issuer=${encodeURIComponent(emisor)}&algorithm=SHA1&digits=${DIGITOS}&period=${PASO_S}`;

module.exports = { generarSecreto, codigoDe, contadorAhora, verificar, uriOtpauth };
