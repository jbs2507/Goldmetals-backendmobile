// Cifra y descifra textos cortos (el secreto de la verificación en dos pasos) con AES-256-GCM.
// La clave sale de CLAVE_CIFRADO (o, si no existe, de JWT_SECRET). El texto cifrado lleva el formato "v1:iv:etiqueta:datos" (base64).
const crypto = require('node:crypto');
const env = require('../config/env');

const clave = () => crypto.createHash('sha256').update(`goldmetals-cifrado|${env.CLAVE_CIFRADO || env.JWT_SECRET}`).digest();

function cifrar(texto) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', clave(), iv);
  const datos = Buffer.concat([c.update(String(texto), 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), datos.toString('base64')].join(':');
}

/** Devuelve el texto original, o null si no se puede leer (clave distinta o dato dañado). */
function descifrar(cifrado) {
  try {
    const [v, iv, tag, datos] = String(cifrado).split(':');
    if (v !== 'v1') return null;
    const d = crypto.createDecipheriv('aes-256-gcm', clave(), Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(datos, 'base64')), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}

module.exports = { cifrar, descifrar };
