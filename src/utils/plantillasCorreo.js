// Plantillas HTML de los correos. Se arman con tablas y estilos "en línea" porque los programas de correo
// (Gmail, Outlook...) ignoran casi todo el CSS moderno. El logo viaja adjunto (cid) para que se vea sin depender de ninguna dirección web.
const path = require('node:path');

const LEMA = 'Un sistema, toda tu operación';
const SUBLEMA = 'Donde tu oro y tus materiales polimetálicos cobran forma.';
const CID_LOGO = 'logo-goldmetals';

const ORO_CLARO = '#F0D060';
const ORO = '#E3B93C';
const CAFE = '#2A1A06';

const esc = (t) =>
  String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const adjuntoLogo = () => ({
  filename: 'gold-metals-app.png',
  path: path.join(__dirname, '..', 'assets', 'logo-correo.png'),
  cid: CID_LOGO,
  contentDisposition: 'inline',
});

/** Correo de "Olvidé mi contraseña". Devuelve { html, texto, adjuntos }. */
function correoRecuperacion({ nombre, enlace, minutos }) {
  const n = esc(nombre);
  const url = esc(enlace);

  const texto = [
    `Hola ${nombre},`,
    '',
    'Recibimos una solicitud para restablecer la contraseña de tu cuenta en Gold Metals App.',
    '',
    `Crea tu contraseña nueva en este enlace (sirve ${minutos} minutos y solo se puede usar una vez):`,
    enlace,
    '',
    'Si tú no lo pediste, ignora este mensaje: tu contraseña actual seguirá funcionando.',
    '',
    '—',
    LEMA,
    SUBLEMA,
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>Restablece tu contraseña</title>
</head>
<body style="margin:0;padding:0;background-color:#F4F1E8;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#F4F1E8;">Crea tu contraseña nueva. El enlace sirve ${minutos} minutos.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F4F1E8" style="background-color:#F4F1E8;">
  <tr>
    <td align="center" style="padding:32px 12px;">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:#FFFFFF;border-radius:14px;overflow:hidden;font-family:'Segoe UI',Helvetica,Arial,sans-serif;">

        <tr>
          <td align="center" bgcolor="${ORO}" style="background-color:${ORO};background-image:linear-gradient(180deg,${ORO_CLARO} 0%,${ORO} 100%);padding:30px 24px 24px;">
            <img src="cid:${CID_LOGO}" width="190" alt="Gold Metals App" style="display:block;width:190px;max-width:100%;height:auto;border:0;outline:none;">
          </td>
        </tr>

        <tr>
          <td style="padding:36px 40px 8px;color:${CAFE};">
            <h1 style="margin:0 0 18px;font-size:24px;line-height:1.3;font-weight:700;color:${CAFE};">Restablece tu contraseña</h1>
            <p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:#3B2E1A;">Hola, <strong>${n}</strong>.</p>
            <p style="margin:0 0 26px;font-size:16px;line-height:1.6;color:#3B2E1A;">Recibimos una solicitud para crear una contraseña nueva en tu cuenta de <strong>Gold Metals App</strong>. Pulsa el botón para elegirla.</p>
          </td>
        </tr>

        <tr>
          <td align="center" style="padding:0 40px 10px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td align="center" bgcolor="${CAFE}" style="background-color:${CAFE};border-radius:10px;">
                  <a href="${url}" target="_blank" style="display:inline-block;padding:15px 34px;font-size:16px;font-weight:700;color:${ORO_CLARO};text-decoration:none;border-radius:10px;">Crear nueva contraseña</a>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <tr>
          <td style="padding:22px 40px 0;">
            <p style="margin:0 0 6px;font-size:14px;line-height:1.6;color:#6B5A3A;text-align:center;">Este enlace sirve <strong>${minutos} minutos</strong> y solo se puede usar una vez.</p>
          </td>
        </tr>

        <tr>
          <td style="padding:26px 40px 0;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="background-color:#FBF7E8;border-left:4px solid ${ORO};border-radius:6px;padding:14px 16px;">
                  <p style="margin:0 0 6px;font-size:13px;line-height:1.5;color:#6B5A3A;">Si el botón no funciona, copia y pega este enlace en tu navegador:</p>
                  <p style="margin:0;font-size:13px;line-height:1.5;word-break:break-all;"><a href="${url}" target="_blank" style="color:#8A6A12;text-decoration:underline;">${url}</a></p>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <tr>
          <td style="padding:24px 40px 34px;">
            <p style="margin:0;font-size:14px;line-height:1.6;color:#6B5A3A;"><strong style="color:${CAFE};">¿No fuiste tú?</strong> Ignora este mensaje. Tu contraseña actual seguirá funcionando y nadie puede cambiarla sin este enlace.</p>
          </td>
        </tr>

        <tr>
          <td align="center" bgcolor="${CAFE}" style="background-color:${CAFE};padding:30px 24px 28px;">
            <p style="margin:0 0 6px;font-size:19px;line-height:1.35;font-weight:700;color:${ORO_CLARO};">${esc(LEMA)}</p>
            <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#E7D9A8;">${esc(SUBLEMA)}</p>
            <p style="margin:0;font-size:12px;line-height:1.5;color:#A8946A;">Este es un mensaje automático, por favor no respondas a este correo.</p>
          </td>
        </tr>

      </table>
    </td>
  </tr>
</table>
</body>
</html>`;

  return { html, texto, adjuntos: [adjuntoLogo()] };
}

/** Correo con el código para confirmar el correo de un usuario nuevo. Devuelve { html, texto, adjuntos }. */
function correoVerificacion({ nombre, codigo, minutos, enlace }) {
  const n = esc(nombre);
  const url = esc(enlace);
  const c = esc(codigo);

  const texto = [
    `Hola ${nombre},`,
    '',
    'El administrador te creó una cuenta en Gold Metals App. Antes de poder entrar tienes que confirmar tu correo.',
    '',
    `Tu código de confirmación es: ${codigo}`,
    `(sirve ${minutos} minutos y solo se puede usar una vez)`,
    '',
    'Escríbelo en esta página:',
    enlace,
    '',
    'Escribe el código y crea tu contraseña en la pantalla de confirmación para activar tu cuenta.',
    'Si no esperabas este mensaje, ignóralo: tu cuenta no se activará sin el código.',
    '',
    '—',
    LEMA,
    SUBLEMA,
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>Confirma tu correo</title>
</head>
<body style="margin:0;padding:0;background-color:#F4F1E8;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#F4F1E8;">Tu código de confirmación es ${c}. Sirve ${minutos} minutos.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F4F1E8" style="background-color:#F4F1E8;">
  <tr>
    <td align="center" style="padding:32px 12px;">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:#FFFFFF;border-radius:14px;overflow:hidden;font-family:'Segoe UI',Helvetica,Arial,sans-serif;">

        <tr>
          <td align="center" bgcolor="${ORO}" style="background-color:${ORO};background-image:linear-gradient(180deg,${ORO_CLARO} 0%,${ORO} 100%);padding:30px 24px 24px;">
            <img src="cid:${CID_LOGO}" width="190" alt="Gold Metals App" style="display:block;width:190px;max-width:100%;height:auto;border:0;outline:none;">
          </td>
        </tr>

        <tr>
          <td style="padding:36px 40px 8px;color:${CAFE};">
            <h1 style="margin:0 0 18px;font-size:24px;line-height:1.3;font-weight:700;color:${CAFE};">Confirma tu correo</h1>
            <p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:#3B2E1A;">Hola, <strong>${n}</strong>.</p>
            <p style="margin:0 0 22px;font-size:16px;line-height:1.6;color:#3B2E1A;">El administrador te creó una cuenta en <strong>Gold Metals App</strong>. Para activarla, escribe este código en la página de confirmación.</p>
          </td>
        </tr>

        <tr>
          <td align="center" style="padding:0 40px 8px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td align="center" bgcolor="#FBF7E8" style="background-color:#FBF7E8;border:2px dashed ${ORO};border-radius:12px;padding:16px 34px;">
                  <span style="font-family:'Courier New',Courier,monospace;font-size:36px;line-height:1.2;font-weight:700;letter-spacing:10px;color:${CAFE};">${c}</span>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <tr>
          <td style="padding:14px 40px 0;">
            <p style="margin:0;font-size:14px;line-height:1.6;color:#6B5A3A;text-align:center;">Este código sirve <strong>${minutos} minutos</strong> y solo se puede usar una vez.</p>
          </td>
        </tr>

        <tr>
          <td align="center" style="padding:24px 40px 10px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td align="center" bgcolor="${CAFE}" style="background-color:${CAFE};border-radius:10px;">
                  <a href="${url}" target="_blank" style="display:inline-block;padding:15px 34px;font-size:16px;font-weight:700;color:${ORO_CLARO};text-decoration:none;border-radius:10px;">Confirmar mi correo</a>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <tr>
          <td style="padding:20px 40px 0;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="background-color:#FBF7E8;border-left:4px solid ${ORO};border-radius:6px;padding:14px 16px;">
                  <p style="margin:0 0 6px;font-size:13px;line-height:1.5;color:#6B5A3A;">Si el botón no funciona, copia y pega este enlace en tu navegador:</p>
                  <p style="margin:0;font-size:13px;line-height:1.5;word-break:break-all;"><a href="${url}" target="_blank" style="color:#8A6A12;text-decoration:underline;">${url}</a></p>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <tr>
          <td style="padding:24px 40px 34px;">
            <p style="margin:0;font-size:14px;line-height:1.6;color:#6B5A3A;"><strong style="color:${CAFE};">¿No esperabas este mensaje?</strong> Ignóralo. Tu cuenta no se activará sin este código y nadie puede entrar con ella.</p>
          </td>
        </tr>

        <tr>
          <td align="center" bgcolor="${CAFE}" style="background-color:${CAFE};padding:30px 24px 28px;">
            <p style="margin:0 0 6px;font-size:19px;line-height:1.35;font-weight:700;color:${ORO_CLARO};">${esc(LEMA)}</p>
            <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#E7D9A8;">${esc(SUBLEMA)}</p>
            <p style="margin:0;font-size:12px;line-height:1.5;color:#A8946A;">Este es un mensaje automático, por favor no respondas a este correo.</p>
          </td>
        </tr>

      </table>
    </td>
  </tr>
</table>
</body>
</html>`;

  return { html, texto, adjuntos: [adjuntoLogo()] };
}

const ORIGENES = {
  recuperacion: 'Cambiaste tu contraseña con el enlace de recuperación.',
  perfil: 'Cambiaste tu contraseña desde tu perfil.',
  admin: 'Un administrador de Gold Metals App restableció tu contraseña.',
};

/** Aviso de seguridad: "tu contraseña fue cambiada". origen: 'recuperacion' | 'perfil' | 'admin'. */
function correoCambioContrasena({ nombre, origen, fecha, enlaceRecuperar }) {
  const n = esc(nombre);
  const url = esc(enlaceRecuperar);
  const que = ORIGENES[origen] || ORIGENES.perfil;

  const texto = [
    `Hola ${nombre},`,
    '',
    'La contraseña de tu cuenta en Gold Metals App fue cambiada.',
    `${que} (${fecha})`,
    'Por seguridad, cerramos tus sesiones abiertas.',
    '',
    `Si no fuiste tú, restablece tu contraseña de inmediato aquí: ${enlaceRecuperar}`,
    'y avisa al administrador de tu empresa.',
    '',
    '—',
    LEMA,
    SUBLEMA,
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>Tu contraseña fue cambiada</title>
</head>
<body style="margin:0;padding:0;background-color:#F4F1E8;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#F4F1E8;">La contraseña de tu cuenta fue cambiada. Si no fuiste tú, actúa ahora.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F4F1E8" style="background-color:#F4F1E8;">
  <tr>
    <td align="center" style="padding:32px 12px;">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:#FFFFFF;border-radius:14px;overflow:hidden;font-family:'Segoe UI',Helvetica,Arial,sans-serif;">

        <tr>
          <td align="center" bgcolor="${ORO}" style="background-color:${ORO};background-image:linear-gradient(180deg,${ORO_CLARO} 0%,${ORO} 100%);padding:30px 24px 24px;">
            <img src="cid:${CID_LOGO}" width="190" alt="Gold Metals App" style="display:block;width:190px;max-width:100%;height:auto;border:0;outline:none;">
          </td>
        </tr>

        <tr>
          <td style="padding:36px 40px 8px;color:${CAFE};">
            <h1 style="margin:0 0 18px;font-size:24px;line-height:1.3;font-weight:700;color:${CAFE};">Tu contraseña fue cambiada</h1>
            <p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:#3B2E1A;">Hola, <strong>${n}</strong>.</p>
            <p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:#3B2E1A;">La contraseña de tu cuenta de <strong>Gold Metals App</strong> fue cambiada.</p>
          </td>
        </tr>

        <tr>
          <td style="padding:0 40px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="background-color:#FBF7E8;border-left:4px solid ${ORO};border-radius:6px;padding:14px 16px;">
                  <p style="margin:0 0 4px;font-size:14px;line-height:1.5;color:#3B2E1A;">${esc(que)}</p>
                  <p style="margin:0 0 4px;font-size:13px;line-height:1.5;color:#6B5A3A;">${esc(fecha)}</p>
                  <p style="margin:0;font-size:13px;line-height:1.5;color:#6B5A3A;">Por seguridad, cerramos tus sesiones abiertas.</p>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <tr>
          <td style="padding:28px 40px 8px;">
            <p style="margin:0;font-size:15px;line-height:1.6;color:#3B2E1A;"><strong>¿No fuiste tú?</strong> Alguien más podría tener acceso a tu cuenta. Crea una contraseña nueva ahora y avisa al administrador de tu empresa.</p>
          </td>
        </tr>

        <tr>
          <td align="center" style="padding:14px 40px 36px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td align="center" bgcolor="${CAFE}" style="background-color:${CAFE};border-radius:10px;">
                  <a href="${url}" target="_blank" style="display:inline-block;padding:14px 30px;font-size:15px;font-weight:700;color:${ORO_CLARO};text-decoration:none;border-radius:10px;">Proteger mi cuenta</a>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <tr>
          <td align="center" bgcolor="${CAFE}" style="background-color:${CAFE};padding:30px 24px 28px;">
            <p style="margin:0 0 6px;font-size:19px;line-height:1.35;font-weight:700;color:${ORO_CLARO};">${esc(LEMA)}</p>
            <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#E7D9A8;">${esc(SUBLEMA)}</p>
            <p style="margin:0;font-size:12px;line-height:1.5;color:#A8946A;">Este es un mensaje automático, por favor no respondas a este correo.</p>
          </td>
        </tr>

      </table>
    </td>
  </tr>
</table>
</body>
</html>`;

  return { html, texto, adjuntos: [adjuntoLogo()] };
}

/**
 * Aviso de producción para el administrador: cuando una producción pasa a EN_PROCESO (con el empleado encargado) y cuando se finaliza.
 * datos: { nombre, evento: 'ASIGNADA' | 'FINALIZADA', codigo, producto, cantidad, cliente, pedido, entrega, empleado }
 */
function correoProduccion({ nombre, evento, codigo, producto, cantidad, cliente, pedido, entrega, empleado }) {
  const asignada = evento === 'ASIGNADA';
  const titulo = asignada ? `Producción #${codigo} en proceso` : `Producción #${codigo} finalizada`;
  const intro = asignada
    ? 'Una producción pasó a En proceso en Gold Metals App.'
    : 'Una producción se finalizó y lo producido entró al inventario. El empleado encargado ya quedó disponible para otra producción.';
  const filas = [
    ['Producción', `#${codigo}`],
    ['Empleado encargado', empleado],
    ['Producto', producto],
    ['Cantidad', cantidad],
    ['Cliente', cliente],
    ['Pedido', pedido],
    ...(asignada && entrega ? [['Entrega estimada', entrega]] : []),
  ].filter(([, v]) => v);

  const texto = [`Hola ${nombre},`, '', intro, '', ...filas.map(([k, v]) => `${k}: ${v}`), '', '—', LEMA, SUBLEMA].join('\n');

  const filasHtml = filas
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 0;font-size:14px;color:#6B5A3A;width:40%;">${esc(k)}</td><td style="padding:6px 0;font-size:14px;color:${CAFE};font-weight:700;">${esc(v)}</td></tr>`
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(titulo)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F4F1E8;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#F4F1E8;">${esc(intro)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F4F1E8" style="background-color:#F4F1E8;">
  <tr>
    <td align="center" style="padding:32px 12px;">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:#FFFFFF;border-radius:14px;overflow:hidden;font-family:'Segoe UI',Helvetica,Arial,sans-serif;">

        <tr>
          <td align="center" bgcolor="${ORO}" style="background-color:${ORO};background-image:linear-gradient(180deg,${ORO_CLARO} 0%,${ORO} 100%);padding:30px 24px 24px;">
            <img src="cid:${CID_LOGO}" width="190" alt="Gold Metals App" style="display:block;width:190px;max-width:100%;height:auto;border:0;outline:none;">
          </td>
        </tr>

        <tr>
          <td style="padding:36px 40px 8px;color:${CAFE};">
            <h1 style="margin:0 0 18px;font-size:24px;line-height:1.3;font-weight:700;color:${CAFE};">${esc(titulo)}</h1>
            <p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:#3B2E1A;">Hola, <strong>${esc(nombre)}</strong>.</p>
            <p style="margin:0 0 22px;font-size:16px;line-height:1.6;color:#3B2E1A;">${esc(intro)}</p>
          </td>
        </tr>

        <tr>
          <td style="padding:0 40px 32px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="background-color:#FBF7E8;border-left:4px solid ${ORO};border-radius:6px;padding:12px 16px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${filasHtml}</table>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <tr>
          <td align="center" bgcolor="${CAFE}" style="background-color:${CAFE};padding:30px 24px 28px;">
            <p style="margin:0 0 6px;font-size:19px;line-height:1.35;font-weight:700;color:${ORO_CLARO};">${esc(LEMA)}</p>
            <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#E7D9A8;">${esc(SUBLEMA)}</p>
            <p style="margin:0;font-size:12px;line-height:1.5;color:#A8946A;">Este es un mensaje automático, por favor no respondas a este correo.</p>
          </td>
        </tr>

      </table>
    </td>
  </tr>
</table>
</body>
</html>`;

  return { html, texto, asunto: `${titulo} - Gold Metals App`, adjuntos: [adjuntoLogo()] };
}

/** Aviso de seguridad: "iniciaron sesión en tu cuenta desde un dispositivo nuevo". */
function correoInicioNuevo({ nombre, fecha, ip, navegador, enlaceRecuperar }) {
  const n = esc(nombre);
  const url = esc(enlaceRecuperar);

  const texto = [
    `Hola ${nombre},`,
    '',
    'Iniciaron sesión en tu cuenta de Gold Metals App desde un dispositivo o una conexión que no habíamos visto antes.',
    `Fecha: ${fecha}`,
    `Navegador: ${navegador}`,
    `Dirección de internet (IP): ${ip}`,
    '',
    'Si fuiste tú, no tienes que hacer nada.',
    `Si no fuiste tú, cambia tu contraseña de inmediato aquí: ${enlaceRecuperar}`,
    'y avisa al administrador de tu empresa.',
    '',
    '—',
    LEMA,
    SUBLEMA,
  ].join('\n');

  const fila = (k, v) => `<p style="margin:0 0 4px;font-size:14px;line-height:1.5;color:#3B2E1A;"><strong>${esc(k)}:</strong> ${esc(v)}</p>`;
  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>Nuevo inicio de sesión</title>
</head>
<body style="margin:0;padding:0;background-color:#F4F1E8;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F4F1E8" style="background-color:#F4F1E8;">
  <tr>
    <td align="center" style="padding:32px 12px;">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:#FFFFFF;border-radius:14px;overflow:hidden;font-family:'Segoe UI',Helvetica,Arial,sans-serif;">
        <tr>
          <td align="center" bgcolor="${ORO}" style="background-color:${ORO};background-image:linear-gradient(180deg,${ORO_CLARO} 0%,${ORO} 100%);padding:30px 24px 24px;">
            <img src="cid:${CID_LOGO}" width="190" alt="Gold Metals App" style="display:block;width:190px;max-width:100%;height:auto;border:0;outline:none;">
          </td>
        </tr>
        <tr>
          <td style="padding:36px 40px 8px;color:${CAFE};">
            <h1 style="margin:0 0 18px;font-size:24px;line-height:1.3;font-weight:700;color:${CAFE};">Nuevo inicio de sesión</h1>
            <p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:#3B2E1A;">Hola, <strong>${n}</strong>.</p>
            <p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:#3B2E1A;">Iniciaron sesión en tu cuenta de <strong>Gold Metals App</strong> desde un dispositivo o una conexión que no habíamos visto antes.</p>
          </td>
        </tr>
        <tr>
          <td style="padding:0 40px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="background-color:#FBF7E8;border-left:4px solid ${ORO};border-radius:6px;padding:14px 16px;">
                  ${fila('Fecha', fecha)}
                  ${fila('Navegador', navegador)}
                  ${fila('Dirección (IP)', ip)}
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:28px 40px 8px;">
            <p style="margin:0;font-size:15px;line-height:1.6;color:#3B2E1A;">Si fuiste tú, no tienes que hacer nada. <strong>¿No fuiste tú?</strong> Crea una contraseña nueva ahora y avisa al administrador de tu empresa.</p>
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:14px 40px 36px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td align="center" bgcolor="${CAFE}" style="background-color:${CAFE};border-radius:10px;">
                  <a href="${url}" target="_blank" style="display:inline-block;padding:14px 30px;font-size:15px;font-weight:700;color:${ORO_CLARO};text-decoration:none;border-radius:10px;">Proteger mi cuenta</a>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td align="center" bgcolor="${CAFE}" style="background-color:${CAFE};padding:30px 24px 28px;">
            <p style="margin:0 0 6px;font-size:19px;line-height:1.35;font-weight:700;color:${ORO_CLARO};">${esc(LEMA)}</p>
            <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#E7D9A8;">${esc(SUBLEMA)}</p>
            <p style="margin:0;font-size:12px;line-height:1.5;color:#A8946A;">Este es un mensaje automático, por favor no respondas a este correo.</p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;

  return { html, texto, adjuntos: [adjuntoLogo()] };
}

module.exports = { correoRecuperacion, correoVerificacion, correoCambioContrasena, correoInicioNuevo, correoProduccion, LEMA, SUBLEMA };

