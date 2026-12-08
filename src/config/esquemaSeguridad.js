const db = require('./db');
const env = require('./env');

/**
 * Agrega lo que necesita la seguridad extra (ver db/23_seguridad.sql): columnas nuevas en usuarios y la tabla eventos_seguridad.
 * Solo AGREGA, nunca borra datos, y si todo ya existe una sola consulta lo comprueba y no hace nada más.
 * También borra los eventos con más de EVENTOS_DIAS días (por defecto 365) para que la tabla no crezca sin fin.
 */
async function asegurarEsquemaSeguridad() {
  if (env.DB_MODE !== 'postgres') return;
  const t = (nombre) => `"${env.DB_SCHEMA}"."${nombre}"`;

  const { rows } = await db.query(
    `SELECT
       (SELECT count(*) FROM pg_attribute WHERE attrelid = to_regclass($1)
          AND attname IN ('bloqueado_hasta', 'sesion_version', 'totp_secreto', 'totp_activo', 'totp_recuperacion') AND NOT attisdropped) = 5 AS cols,
       to_regclass($2) IS NOT NULL AS tabla`,
    [t('usuarios'), t('eventos_seguridad')]
  );
  if (!(rows[0].cols && rows[0].tabla)) {
    await db.query(`
      ALTER TABLE ${t('usuarios')}
        ADD COLUMN IF NOT EXISTS bloqueado_hasta   TIMESTAMP(3) NULL,
        ADD COLUMN IF NOT EXISTS sesion_version    INT          NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS totp_secreto      VARCHAR(255) NULL,
        ADD COLUMN IF NOT EXISTS totp_activo       BOOLEAN      NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS totp_recuperacion TEXT         NULL`);
    await db.query(`
      CREATE TABLE IF NOT EXISTS ${t('eventos_seguridad')} (
        id_evento  INT GENERATED ALWAYS AS IDENTITY,
        fecha      TIMESTAMP(3) NOT NULL DEFAULT (timezone('utc', now())),
        tipo       VARCHAR(40)  NOT NULL,
        id_usuario INT          NULL,
        correo     VARCHAR(150) NULL,
        ip         VARCHAR(64)  NULL,
        agente     VARCHAR(255) NULL,
        huella     VARCHAR(64)  NULL,
        detalle    JSONB        NULL,
        CONSTRAINT pk_eventos_seguridad PRIMARY KEY (id_evento)
      )`);
    await db.query(`CREATE INDEX IF NOT EXISTS ix_eventos_seguridad_fecha ON ${t('eventos_seguridad')} (fecha DESC)`);
    await db.query(`CREATE INDEX IF NOT EXISTS ix_eventos_seguridad_usuario ON ${t('eventos_seguridad')} (id_usuario, tipo, huella)`);
    await db.query(`ALTER TABLE ${t('eventos_seguridad')} ENABLE ROW LEVEL SECURITY`);
  }

  await db.query(`DELETE FROM ${t('eventos_seguridad')} WHERE fecha < (timezone('utc', now()) - ($1 || ' days')::interval)`, [String(env.EVENTOS_DIAS)]);
}

module.exports = { asegurarEsquemaSeguridad };
