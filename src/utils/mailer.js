// Envío de correos. Si configuras el correo (SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_FROM en el .env) y tienes
// instalado nodemailer (npm install nodemailer), el mensaje sale por correo. Si no, en desarrollo el mensaje
// se imprime en la consola del backend (así puedes probar sin servidor de correo).
const env = require('../config/env');

// El transporte SMTP se crea UNA sola vez y se reutiliza (pool). Antes se creaba uno nuevo en cada envío, y cada envío
// pagaba de nuevo la conexión + TLS + login con Gmail (varios segundos). Con el pool, solo el primer correo abre la conexión.
let transporte = null;
let nodemailerFaltante = false;

function obtenerTransporte() {
  if (transporte) return transporte;
  let nodemailer;
  try {
    nodemailer = require('nodemailer');
  } catch {
    if (!nodemailerFaltante) console.error('[correo] Falta instalar nodemailer: npm install nodemailer');
    nodemailerFaltante = true;
    return null;
  }
  transporte = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    pool: true,
    maxConnections: 2,
    maxMessages: 100,
    // Si el servidor de correo no responde, se corta pronto en vez de dejar el envío colgado minutos.
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });
  return transporte;
}

/** ¿Hay un servidor de correo configurado (y no estamos en pruebas)? */
const correoConfigurado = () => Boolean(process.env.SMTP_HOST) && env.NODE_ENV !== 'test';

async function enviarCorreo({ para, asunto, texto, html, adjuntos }) {
  // En las pruebas automáticas jamás se envía correo de verdad (el .env tiene tus datos reales).
  if (correoConfigurado()) {
    const t = obtenerTransporte();
    if (t) {
      await t.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to: para, subject: asunto, text: texto, html, attachments: adjuntos });
      return { enviado: true };
    }
  }

  if (env.NODE_ENV === 'development') {
    console.log(`\n[correo] (modo desarrollo: no se envió por correo, aquí está el mensaje)\nPara: ${para}\nAsunto: ${asunto}\n${texto}\n`);
  } else if (env.NODE_ENV !== 'test') {
    console.error('[correo] No hay correo configurado (SMTP_HOST): no se pudo enviar el mensaje de recuperación.');
  }
  return { enviado: false };
}

module.exports = { enviarCorreo, correoConfigurado };
