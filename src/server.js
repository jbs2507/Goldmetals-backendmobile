const app = require('./app');
const env = require('./config/env');
const { conectar, desconectar } = require('./config/db');
const permisoService = require('./services/permisoService');
const tipoService = require('./services/tipoIdentificacionService');
const divipolaService = require('./services/divipolaService');
const { asegurarEsquema } = require('./config/esquema');
const { asegurarEsquemaSeguridad } = require('./config/esquemaSeguridad');

async function iniciar() {
  await conectar();
  // El esquema (solo agrega lo que falte; si todo está listo no hace nada) y los catálogos se preparan AL MISMO TIEMPO.
  await Promise.all([
    asegurarEsquema().catch((e) => console.error(`[db] No se pudo completar el esquema (${e.message}). Ejecuta db/04_empleados_acceso.sql, db/05_documentos_archivo.sql, db/06_datos_base_compras.sql y db/07_unidad_polimetalicos.sql y db/08_unidad_arenas_gt.sql en Supabase.`)),
    asegurarEsquemaSeguridad().catch((e) => console.error(`[db] No se pudo completar el esquema de seguridad (${e.message}). Ejecuta db/23_seguridad.sql en Supabase.`)),
    permisoService.precalentar(),
    tipoService.mapaPorId().catch(() => {}),
  ]);
  divipolaService.precalentar(); // departamentos y municipios de Colombia, en segundo plano (no retrasa el arranque)
  const servidor = app.listen(env.PORT, () => {
    console.log(`[server] GoldMetals API en http://localhost:${env.PORT}/api (${env.NODE_ENV})`);
  });

  // Al apagar (Ctrl+C) se devuelven las conexiones a Supabase de inmediato: si se quedaran abiertas, al volver a encender
  // contarían contra el límite del pooler (15 en total) y podrían llenarlo.
  const cerrar = () => {
    servidor.close(async () => {
      await desconectar().catch(() => {});
      process.exit(0);
    });
    if (servidor.closeAllConnections) servidor.closeAllConnections(); // no esperar a las conexiones HTTP en reposo
  };
  process.on('SIGINT', cerrar);
  process.on('SIGTERM', cerrar);
  // nodemon reinicia con esta señal: se cierra el pool ANTES de que arranque la nueva copia (antes quedaban conexiones colgadas).
  process.once('SIGUSR2', async () => {
    await desconectar().catch(() => {});
    process.kill(process.pid, 'SIGUSR2');
  });
}

iniciar().catch((e) => {
  console.error('[server] No se pudo iniciar:', e.message);
  process.exit(1);
});
