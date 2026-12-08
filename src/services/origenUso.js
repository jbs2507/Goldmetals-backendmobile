const env = require('../config/env');
const db = require('../config/db');

/**
 * ¿Una mina o un acopio ya se usó en compras, pedidos, ventas, producción o inventario?
 * Sirve para decidir si se puede eliminar (si ya se usó, solo se puede inactivar). En las pruebas (memoria) nada se usa.
 */
const t = (nombre) => `"${env.DB_SCHEMA}"."${nombre}"`;

async function acopioEnUso(idAcopio) {
  if (env.DB_MODE !== 'postgres') return false;
  const { rows } = await db.query(
    `SELECT (EXISTS (SELECT 1 FROM ${t('compras')} WHERE id_acopio = $1)
          OR EXISTS (SELECT 1 FROM ${t('pedidos')} WHERE id_acopio = $1)
          OR EXISTS (SELECT 1 FROM ${t('ventas')} WHERE id_acopio = $1)
          OR EXISTS (SELECT 1 FROM ${t('registros_produccion')} WHERE id_acopio = $1)
          OR EXISTS (SELECT 1 FROM ${t('movimientos_inventario')} WHERE id_acopio = $1)) AS uso`,
    [idAcopio],
  );
  return Boolean(rows[0] && rows[0].uso);
}

async function minaEnUso(idMina) {
  if (env.DB_MODE !== 'postgres') return false;
  const { rows } = await db.query(
    `SELECT (EXISTS (SELECT 1 FROM ${t('detalles_compra')} WHERE id_mina = $1)
          OR EXISTS (SELECT 1 FROM ${t('registros_produccion')} WHERE id_mina = $1)
          OR EXISTS (SELECT 1 FROM ${t('movimientos_inventario')} WHERE id_mina = $1)) AS uso`,
    [idMina],
  );
  return Boolean(rows[0] && rows[0].uso);
}

module.exports = { acopioEnUso, minaEnUso };
