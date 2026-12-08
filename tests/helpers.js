// Utilidades compartidas por las pruebas de integración.
// NODE_ENV=test debe fijarse ANTES de cargar la app (baja el costo del hash y silencia el log).
process.env.NODE_ENV = 'test';

const app = require('../src/app');
const { conectar, desconectar } = require('../src/config/db');

const ADMIN = { correo: 'admin@mmmetalsgold.com', contrasena: 'Admin12345' };

/** Levanta la app en un puerto libre y devuelve un cliente HTTP sencillo. */
async function iniciarServidor() {
  await conectar(); // en modo memoria no hace nada
  const servidor = await new Promise((ok) => {
    const s = app.listen(0, () => ok(s));
  });
  const base = `http://127.0.0.1:${servidor.address().port}`;

  async function api(metodo, ruta, { token, cuerpo } = {}) {
    const headers = {};
    if (cuerpo !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    const r = await fetch(base + ruta, {
      method: metodo,
      headers,
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
    });
    const texto = await r.text();
    let json = null;
    try { json = texto ? JSON.parse(texto) : null; } catch { /* respuesta sin cuerpo */ }
    return { status: r.status, cuerpo: json };
  }

  async function loginComo(credenciales) {
    const r = await api('POST', '/api/auth/login', { cuerpo: credenciales });
    return r.cuerpo && r.cuerpo.token;
  }

  const loginAdmin = () => loginComo(ADMIN);

  const cerrar = async () => {
    if (servidor.closeAllConnections) servidor.closeAllConnections();
    servidor.close();
    await desconectar();
  };

  return { base, api, loginComo, loginAdmin, cerrar };
}

module.exports = { iniciarServidor, ADMIN };
