const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const NODE_ENV = process.env.NODE_ENV || 'development';
const leerDb = (nombre) => process.env[`${NODE_ENV === 'test' ? 'TEST_DB_' : 'DB_'}${nombre}`];

const env = {
  NODE_ENV,
  PORT: Number(process.env.PORT) || 3000,
  CORS_ORIGIN: (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  // Máximo de conexiones a la base POR cada backend encendido. El pooler de Supabase en modo sesión (puerto 5432) permite 15 EN TOTAL
  // para todos los que usen esa base (cada persona que corre el backend, el panel de Supabase...). Con 5 caben tres personas a la vez;
  // si fueran más, baja este valor en el .env (DB_POOL_MAX=4 o 3).
  DB_POOL_MAX: Math.max(2, Number(process.env.DB_POOL_MAX) || 5),
  // Detrás de un proxy o hosting (Render, Railway, Nginx...) pon TRUST_PROXY=1: así los límites de intentos ven la dirección
  // real de cada persona y no la del proxy (si no, todos compartirían el mismo límite). En tu computador déjalo vacío.
  TRUST_PROXY: (() => {
    const v = process.env.TRUST_PROXY;
    if (!v) return false;
    if (/^\d+$/.test(v)) return Number(v);
    return v === 'true' ? true : v;
  })(),
  // Seguridad por dirección de internet (IP). Listas separadas por coma; aceptan IPs sueltas y rangos IPv4 (ej. 203.0.113.0/24).
  // IPS_BLOQUEADAS: nunca pueden usar la API. IPS_PERMITIDAS: se saltan los límites y el bloqueo automático (ej. tu oficina).
  IPS_BLOQUEADAS: (process.env.IPS_BLOQUEADAS || '').split(',').map((v) => v.trim()).filter(Boolean),
  IPS_PERMITIDAS: (process.env.IPS_PERMITIDAS || '').split(',').map((v) => v.trim()).filter(Boolean),
  // Tope de peticiones por IP cada minuto en toda la API (anti inundación / spam). Por defecto 300.
  LIMITE_API_POR_MIN: Math.max(10, Number(process.env.LIMITE_API_POR_MIN) || 300),
  // Seguridad de cuentas.
  // Clave con la que se cifra el secreto de la verificación en dos pasos en la base. Si no se define se usa JWT_SECRET, pero entonces
  // cambiar JWT_SECRET dejaría ilegibles esos secretos: define CLAVE_CIFRADO una vez y NO la cambies.
  CLAVE_CIFRADO: process.env.CLAVE_CIFRADO || '',
  // Intentos fallidos seguidos para bloquear una cuenta (en la base, sobrevive a reinicios) y cuántos minutos dura el bloqueo.
  CUENTA_MAX_INTENTOS: Math.max(3, Number(process.env.CUENTA_MAX_INTENTOS) || 10),
  CUENTA_BLOQUEO_MIN: Math.max(1, Number(process.env.CUENTA_BLOQUEO_MIN) || 15),
  // CAPTCHA (Cloudflare Turnstile): sin TURNSTILE_SECRET queda apagado. La llave pública (VITE_TURNSTILE_SITE_KEY) va en el .env de la web.
  TURNSTILE_SECRET: process.env.TURNSTILE_SECRET || '',
  // Cuántos días se guarda el registro de eventos de seguridad.
  EVENTOS_DIAS: Math.max(30, Number(process.env.EVENTOS_DIAS) || 365),
  // Zona horaria que se usa para las fechas de los correos.
  ZONA_HORARIA: process.env.ZONA_HORARIA || 'America/Bogota',
  // Correo del administrador principal (la cuenta que nadie puede editar, inactivar ni eliminar desde Usuarios).
  // Lo fija `npm run crear-admin` en el .env. Las pruebas automáticas siempre usan el de ejemplo.
  ADMIN_EMAIL: NODE_ENV === 'test' ? 'admin@mmmetalsgold.com' : String(process.env.ADMIN_EMAIL || 'admin@mmmetalsgold.com').trim().toLowerCase(),
  // En producción el CORS solo acepta CORS_ORIGIN. Pon CORS_PERMITIR_LOCALHOST=true solo mientras pruebas la app móvil desde Chrome/Edge.
  CORS_PERMITIR_LOCALHOST: NODE_ENV !== 'production' || String(process.env.CORS_PERMITIR_LOCALHOST || '').toLowerCase() === 'true',
  // El oro comprado sale del inventario cuando se vende o cuando se va en el lingote producido: al finalizar una producción se descuenta
  // el material libre del mismo insumo y acopio (salida AJUSTE_SALIDA) además de dar entrada al producto. Encendido por defecto;
  // PRODUCCION_DESCUENTA_MATERIA_PRIMA=false lo apaga (la producción solo suma, comportamiento anterior).
  PRODUCCION_DESCUENTA_MATERIA_PRIMA: String(process.env.PRODUCCION_DESCUENTA_MATERIA_PRIMA || 'true').toLowerCase() !== 'false',
  JWT_SECRET: process.env.JWT_SECRET || 'secreto_solo_para_desarrollo',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '8h',
  // Duración del token cuando el usuario marca "Recordarme"
  JWT_EXPIRES_IN_RECORDAR: process.env.JWT_EXPIRES_IN_RECORDAR || '7d',
  // La API siempre usa PostgreSQL (Supabase). Solo las pruebas automáticas corren sin base (TEST_DB_MODE).
  DB_MODE: NODE_ENV === 'test' ? (process.env.TEST_DB_MODE || 'memoria') : 'postgres',
  // Cuánto viven en memoria los catálogos (módulos, privilegios, tipos, acopios...). 0 = apagado (así corren las pruebas).
  CATALOGOS_CACHE_MS: Number(process.env.CATALOGOS_CACHE_MS ?? (NODE_ENV === 'test' ? 0 : 60000)),
  // Datos de conexión (Session pooler de Supabase). En pruebas se leen de TEST_DB_*, para no tocar la base real.
  DB_HOST: leerDb('HOST'),
  DB_PORT: Number(leerDb('PORT')) || 5432,
  DB_NAME: leerDb('NAME') || 'postgres',
  DB_USER: leerDb('USER'),
  DB_PASSWORD: leerDb('PASSWORD'),
  // Esquema donde viven las tablas (public en Supabase; dbo si no las moviste).
  DB_SCHEMA: process.env.DB_SCHEMA || 'public',
  // SSL: por defecto activo, salvo que la base sea local. DB_SSL=false lo apaga.
  DB_SSL: leerDb('SSL'),
};

if (!/^[a-z_][a-z0-9_]*$/.test(env.DB_SCHEMA)) {
  throw new Error('DB_SCHEMA no es válido (solo minúsculas, números y guion bajo)');
}

// En producción no se permite arrancar con el secreto por defecto.
if (env.NODE_ENV === 'production' && (!process.env.JWT_SECRET || process.env.JWT_SECRET.startsWith('cambiar_'))) {
  throw new Error('JWT_SECRET debe definirse con un valor seguro en producción');
}

module.exports = env;
