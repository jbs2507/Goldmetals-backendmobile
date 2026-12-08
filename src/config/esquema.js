const db = require('./db');
const env = require('./env');

/**
 * Completa el esquema con lo que las versiones nuevas necesitan (solo AGREGA, nunca borra ni modifica datos; se puede repetir).
 * Es lo mismo que hace db/04_empleados_acceso.sql: si ya lo ejecutaste, aquí no pasa nada.
 *  - empleados.id_usuario: une a un empleado "con acceso al sistema" con su usuario.
 *  - minas / acopios: deja Mina Bolívar (Acopio Bolívar) y Mina Chocó (Acopio Chocó); la "Mina principal" de ejemplo se inactiva.
 *  - insumos.unidad: el material polimetálico (arenas) se mide en g/t; los que se guardaron en kg se pasan a g/t (la restricción de la base sigue aceptando ambos).
 *  - detalles_pedido.nombre_producto: el nombre del producto de cada línea del pedido.
 *  - pagos_pedido.tipo_abono / estado / motivo_anulacion / fecha_anulacion: los pagos del pedido son los abonos (90 % inicial y saldo del 10 %), con su propio módulo (db/14_modulo_abonos.sql).
 *  - detalles_pedido.id_movimiento: el ingreso de insumo (ORO-001, POL-001...) del que sale cada línea (db/13_pedidos_ingreso_insumo.sql).
 *  - documentos_archivo: los bytes de cada documento (PDF) guardado en la tabla documentos.
 *  - clientes.ciudad / direccion / representante_documento y la tabla contratos_cliente: el contrato de colaboración (db/22_contratos_cliente.sql).
 *  - proveedores: los mismos datos de contacto y representante legal que los clientes (db/11_proveedores_datos_contacto.sql).
 *  - ordenes_produccion.id_empleado: el empleado encargado de cada producción en proceso (db/15_produccion_empleado.sql).
 *  - ventas: se quita el índice único ux_ventas_pedido (solo dejaba UNA venta por pedido y un pedido con oro y arenas vende cada material aparte) (db/16_ventas_varias_por_pedido.sql).
 *  - compras.departamento: el departamento donde se hizo la compra, y el precio inicial de las leyes de siempre (db/21_compras_departamento.sql).
 *  - módulo "Leyes": tabla leyes (24k, 22k...) con su precio unitario, detalles_compra.id_ley y el módulo con todos sus privilegios para el Administrador (db/20_modulo_leyes.sql).
 *  - módulo "Minas" (Minas y acopios) con todos sus privilegios para el Administrador, y se elimina la "Mina principal" de ejemplo si no se usó (db/12_modulo_minas.sql).
 */
async function asegurarEsquema() {
  if (env.DB_MODE !== 'postgres') return;
  const tEmpleados = `"${env.DB_SCHEMA}"."empleados"`;
  const tUsuarios = `"${env.DB_SCHEMA}"."usuarios"`;

  // Revisión rápida: UNA sola consulta comprueba si todo ya está en su lugar. Si es así, no se ejecuta nada más
  // (antes eran ~10 consultas seguidas en cada arranque, incluido un ALTER TABLE que bloquea la tabla y llegaba a agotar el tiempo).
  const t = (nombre) => `"${env.DB_SCHEMA}"."${nombre}"`;
  const { rows: estado } = await db.query(
    `SELECT
       EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass($1) AND attname = 'id_usuario' AND NOT attisdropped) AS col,
       EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_empleados_usuario') AS fk,
       COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass($2)), false) AS rls,
       NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_insumos_unidad' AND pg_get_constraintdef(oid) NOT LIKE '%kg%') AS unidad,
       NOT EXISTS (SELECT 1 FROM ${t('insumos')} WHERE tipo_insumo = 'POLIMETALICO' AND unidad_medida = 'kg') AS arenas_gt,
       NOT EXISTS (SELECT 1 FROM ${t('minas')} m WHERE m.nombre = 'Mina principal' AND (m.estado <> 'INACTIVO'
         OR EXISTS (SELECT 1 FROM ${t('acopios')} a WHERE a.id_mina = m.id_mina AND a.estado <> 'INACTIVO'))) AS principal_inactiva,
       to_regclass($3) IS NOT NULL AS indice,
       EXISTS (SELECT 1 FROM ${t('acopios')} a JOIN ${t('minas')} m ON m.id_mina = a.id_mina WHERE m.nombre = 'Mina Bolívar' AND a.nombre = 'Acopio Bolívar')
         AND EXISTS (SELECT 1 FROM ${t('acopios')} a JOIN ${t('minas')} m ON m.id_mina = a.id_mina WHERE m.nombre = 'Mina Chocó' AND a.nombre = 'Acopio Chocó') AS minas_base,
       EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass($4) AND attname = 'nombre_producto' AND NOT attisdropped) AS nombre_producto,
       (SELECT count(*) FROM pg_attribute WHERE attrelid = to_regclass($5) AND attname IN ('ciudad', 'direccion', 'representante_documento') AND NOT attisdropped) = 3 AS cols_cliente,
       to_regclass($6) IS NOT NULL AS contratos,
       (SELECT count(*) FROM pg_attribute WHERE attrelid = to_regclass($7) AND attname IN ('pais', 'telefono', 'correo', 'ciudad', 'direccion', 'representante_nombre', 'representante_correo', 'representante_documento') AND NOT attisdropped) = 8 AS cols_proveedor,
       NOT EXISTS (
         SELECT 1 FROM ${t('acopios')} a JOIN ${t('minas')} m ON m.id_mina = a.id_mina
          WHERE m.nombre = 'Mina principal'
            AND NOT EXISTS (SELECT 1 FROM ${t('compras')} WHERE id_acopio = a.id_acopio) AND NOT EXISTS (SELECT 1 FROM ${t('pedidos')} WHERE id_acopio = a.id_acopio)
            AND NOT EXISTS (SELECT 1 FROM ${t('ventas')} WHERE id_acopio = a.id_acopio) AND NOT EXISTS (SELECT 1 FROM ${t('registros_produccion')} WHERE id_acopio = a.id_acopio)
            AND NOT EXISTS (SELECT 1 FROM ${t('movimientos_inventario')} WHERE id_acopio = a.id_acopio))
       AND NOT EXISTS (
         SELECT 1 FROM ${t('minas')} m
          WHERE m.nombre = 'Mina principal'
            AND NOT EXISTS (SELECT 1 FROM ${t('acopios')} a WHERE a.id_mina = m.id_mina)
            AND NOT EXISTS (SELECT 1 FROM ${t('detalles_compra')} WHERE id_mina = m.id_mina)
            AND NOT EXISTS (SELECT 1 FROM ${t('registros_produccion')} WHERE id_mina = m.id_mina)
            AND NOT EXISTS (SELECT 1 FROM ${t('movimientos_inventario')} WHERE id_mina = m.id_mina)) AS principal_eliminada,
       EXISTS (SELECT 1 FROM ${t('modulos')} WHERE nombre = 'Minas') AS modulo_minas,
       EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass($4) AND attname = 'id_movimiento' AND NOT attisdropped) AS id_movimiento_detalle,
       EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass($8) AND attname = 'tipo_abono' AND NOT attisdropped) AS pagos_abono,
       EXISTS (SELECT 1 FROM ${t('modulos')} WHERE nombre = 'Abonos') AS modulo_abonos,
       EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass($9) AND attname = 'id_empleado' AND NOT attisdropped) AS orden_empleado,
       to_regclass($10) IS NOT NULL AS orden_empleado_indice,
       to_regclass($11) IS NULL AS ventas_sin_indice_unico,
       to_regclass($12) IS NOT NULL AS tabla_leyes,
       EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass($13) AND attname = 'id_ley' AND NOT attisdropped) AS ley_en_detalle,
       EXISTS (SELECT 1 FROM ${t('modulos')} WHERE nombre = 'Leyes') AS modulo_leyes,
       EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass($14) AND attname = 'departamento' AND NOT attisdropped) AS compra_departamento`,
    [t('empleados'), t('documentos_archivo'), t('ux_empleados_usuario'), t('detalles_pedido'), t('clientes'), t('contratos_cliente'), t('proveedores'), t('pagos_pedido'), t('ordenes_produccion'), t('ux_ordenes_empleado_en_proceso'), t('ux_ventas_pedido'), t('leyes'), t('detalles_compra'), t('compras')]
  );
  if (Object.values(estado[0]).every(Boolean)) return;
  const leyesExistian = estado[0].tabla_leyes; // las leyes de siempre (24k, 22k...) solo se cargan al crear la tabla

  await db.query(`ALTER TABLE ${tEmpleados} ADD COLUMN IF NOT EXISTS id_usuario INT NULL`);
  await db.query(`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_empleados_usuario') THEN
        ALTER TABLE ${tEmpleados} ADD CONSTRAINT fk_empleados_usuario
          FOREIGN KEY (id_usuario) REFERENCES ${tUsuarios}(id_usuario);
      END IF;
    END $$`);
  const tDocumentos = `"${env.DB_SCHEMA}"."documentos"`;
  const tArchivos = `"${env.DB_SCHEMA}"."documentos_archivo"`;
  await db.query(`
    CREATE TABLE IF NOT EXISTS ${tArchivos} (
      id_documento INT          NOT NULL PRIMARY KEY REFERENCES ${tDocumentos}(id_documento) ON DELETE CASCADE,
      contenido    BYTEA        NOT NULL,
      tamano       INT          NOT NULL,
      mime         VARCHAR(100) NOT NULL DEFAULT 'application/pdf'
    )`);
  // Igual que el resto de tablas: sin acceso por la API pública de Supabase (el backend usa el usuario postgres, que no se ve afectado).
  await db.query(`ALTER TABLE ${tArchivos} ENABLE ROW LEVEL SECURITY`);

  // Pedidos: el nombre del producto que escribe la persona (la columna `producto` solo guarda el tipo: oro o arenas).
  await db.query(`ALTER TABLE ${t('detalles_pedido')} ADD COLUMN IF NOT EXISTS nombre_producto VARCHAR(150) NULL`);
  // Pedidos: el ingreso de insumo (ORO-001, POL-001...) del que sale cada línea. Su código y su cantidad registrada se muestran en el detalle.
  await db.query(`ALTER TABLE ${t('detalles_pedido')} ADD COLUMN IF NOT EXISTS id_movimiento INT NULL`);
  await db.query(`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_detalles_pedido_movimiento') THEN
        ALTER TABLE ${t('detalles_pedido')} ADD CONSTRAINT fk_detalles_pedido_movimiento
          FOREIGN KEY (id_movimiento) REFERENCES ${t('movimientos_inventario')}(id_movimiento);
      END IF;
    END $$`);

  // La restricción de unidades de insumos: oro en g; polimetálico en kg (o g/t). Solo se reemplaza si todavía es la anterior.
  const tInsumos = `"${env.DB_SCHEMA}"."insumos"`;
  await db.query(`
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_insumos_unidad' AND pg_get_constraintdef(oid) NOT LIKE '%kg%') THEN
        ALTER TABLE ${tInsumos} DROP CONSTRAINT ck_insumos_unidad;
        ALTER TABLE ${tInsumos} ADD CONSTRAINT ck_insumos_unidad CHECK (
          (tipo_insumo = 'ORO' AND unidad_medida = 'g')
          OR (tipo_insumo = 'POLIMETALICO' AND unidad_medida IN ('kg', 'g/t'))
        );
      END IF;
    END $$`);

  // Las arenas polimetálicas se miden en g/t: los insumos guardados antes en kg se corrigen (no cambia ninguna cantidad).
  await db.query(`UPDATE ${tInsumos} SET unidad_medida = 'g/t' WHERE tipo_insumo = 'POLIMETALICO' AND unidad_medida = 'kg'`);

  const tMinas = `"${env.DB_SCHEMA}"."minas"`;
  const tAcopios = `"${env.DB_SCHEMA}"."acopios"`;

  // Minas base: Bolívar y Chocó, cada una con su acopio (el acopio depende de la mina). Solo agrega lo que falte.
  await db.query(`INSERT INTO ${tMinas} (nombre) SELECT v.nombre FROM (VALUES ('Mina Bolívar'), ('Mina Chocó')) AS v(nombre)
     WHERE NOT EXISTS (SELECT 1 FROM ${tMinas} m WHERE m.nombre = v.nombre)`);
  await db.query(`
    INSERT INTO ${tAcopios} (id_mina, nombre)
    SELECT m.id_mina, v.acopio FROM (VALUES ('Mina Bolívar', 'Acopio Bolívar'), ('Mina Chocó', 'Acopio Chocó')) AS v(mina, acopio)
      JOIN ${tMinas} m ON m.nombre = v.mina
     WHERE NOT EXISTS (SELECT 1 FROM ${tAcopios} a WHERE a.id_mina = m.id_mina AND a.nombre = v.acopio)`);
  // La "Mina principal" de ejemplo ya no se usa: se inactiva (no se borra, por si hay compras que la usan) y deja de salir en los formularios.
  await db.query(`
    WITH acopios_inactivados AS (
      UPDATE ${tAcopios} SET estado = 'INACTIVO'
       WHERE estado <> 'INACTIVO' AND id_mina IN (SELECT id_mina FROM ${tMinas} WHERE nombre = 'Mina principal')
   RETURNING 1)
    UPDATE ${tMinas} SET estado = 'INACTIVO' WHERE nombre = 'Mina principal' AND estado <> 'INACTIVO'`);
  // La "Mina principal" de ejemplo se elimina con sus acopios, salvo que ya tenga compras, pedidos, ventas, producción o inventario (entonces queda inactiva).
  const sinUso = (alias, columna) =>
    ['compras', 'pedidos', 'ventas', 'registros_produccion', 'movimientos_inventario']
      .map((tabla) => `NOT EXISTS (SELECT 1 FROM ${t(tabla)} WHERE ${columna} = ${alias}.${columna})`)
      .join(' AND ');
  await db.query(`
    DELETE FROM ${tAcopios} a USING ${tMinas} m
     WHERE m.id_mina = a.id_mina AND m.nombre = 'Mina principal' AND ${sinUso('a', 'id_acopio')}`);
  await db.query(`
    DELETE FROM ${tMinas} m
     WHERE m.nombre = 'Mina principal'
       AND NOT EXISTS (SELECT 1 FROM ${tAcopios} a WHERE a.id_mina = m.id_mina)
       AND NOT EXISTS (SELECT 1 FROM ${t('detalles_compra')} WHERE id_mina = m.id_mina)
       AND NOT EXISTS (SELECT 1 FROM ${t('registros_produccion')} WHERE id_mina = m.id_mina)
       AND NOT EXISTS (SELECT 1 FROM ${t('movimientos_inventario')} WHERE id_mina = m.id_mina)`);

  // Contrato de colaboración de los clientes (ver db/22_contratos_cliente.sql).
  const tClientes = t('clientes');
  const tContratos = t('contratos_cliente');
  await db.query(`ALTER TABLE ${tClientes} ADD COLUMN IF NOT EXISTS ciudad VARCHAR(80) NULL, ADD COLUMN IF NOT EXISTS direccion VARCHAR(200) NULL, ADD COLUMN IF NOT EXISTS representante_documento VARCHAR(30) NULL`);
  await db.query(`
    CREATE TABLE IF NOT EXISTS ${tContratos} (
      id_contrato       INT GENERATED ALWAYS AS IDENTITY,
      id_cliente        INT          NOT NULL,
      estado            VARCHAR(20)  NOT NULL DEFAULT 'GENERADO',
      fecha_contrato    DATE         NOT NULL,
      plantilla_version VARCHAR(20)  NOT NULL,
      datos             JSONB        NOT NULL,
      id_usuario_genera INT          NULL,
      fecha_generacion  TIMESTAMP(3) NOT NULL DEFAULT (timezone('utc', now())),
      fecha_notaria     TIMESTAMP(3) NULL,
      fecha_firma       TIMESTAMP(3) NULL,
      id_documento      INT          NULL,
      CONSTRAINT pk_contratos_cliente PRIMARY KEY (id_contrato),
      CONSTRAINT fk_contratos_cliente_cliente FOREIGN KEY (id_cliente) REFERENCES ${tClientes}(id_cliente),
      CONSTRAINT fk_contratos_cliente_usuario FOREIGN KEY (id_usuario_genera) REFERENCES ${tUsuarios}(id_usuario),
      CONSTRAINT fk_contratos_cliente_documento FOREIGN KEY (id_documento) REFERENCES ${tDocumentos}(id_documento),
      CONSTRAINT ck_contratos_cliente_estado CHECK (estado IN ('GENERADO','EN_NOTARIA','FIRMADO','REEMPLAZADO'))
    )`);
  await db.query(`CREATE INDEX IF NOT EXISTS ix_contratos_cliente_cliente ON ${tContratos}(id_cliente)`);
  await db.query(`ALTER TABLE ${tContratos} ENABLE ROW LEVEL SECURITY`);

  // Proveedores: mismos datos que los clientes (todas opcionales en la base: los proveedores antiguos no las tienen).
  await db.query(`
    ALTER TABLE ${t('proveedores')}
      ADD COLUMN IF NOT EXISTS representante_nombre    VARCHAR(150) NULL,
      ADD COLUMN IF NOT EXISTS representante_correo    VARCHAR(150) NULL,
      ADD COLUMN IF NOT EXISTS representante_documento VARCHAR(30)  NULL,
      ADD COLUMN IF NOT EXISTS pais                    VARCHAR(80)  NULL,
      ADD COLUMN IF NOT EXISTS ciudad                  VARCHAR(80)  NULL,
      ADD COLUMN IF NOT EXISTS direccion               VARCHAR(200) NULL,
      ADD COLUMN IF NOT EXISTS telefono                VARCHAR(50)  NULL,
      ADD COLUMN IF NOT EXISTS correo                  VARCHAR(150) NULL`);

  // Módulo "Minas" (Minas y acopios): se registra y el Administrador recibe todos sus privilegios (los demás roles se los da el Administrador en Roles).
  await db.query(`INSERT INTO ${t('modulos')} (nombre, grupo, solo_ver) SELECT 'Minas', 'Compras', FALSE WHERE NOT EXISTS (SELECT 1 FROM ${t('modulos')} WHERE nombre = 'Minas')`);
  await db.query(`
    INSERT INTO ${t('rol_permiso')} (id_rol, id_modulo, id_privilegio)
    SELECT r.id_rol, m.id_modulo, p.id_privilegio
      FROM ${t('roles')} r CROSS JOIN ${t('modulos')} m CROSS JOIN ${t('privilegios')} p
     WHERE r.nombre = 'Administrador' AND m.nombre = 'Minas'
       AND NOT EXISTS (SELECT 1 FROM ${t('rol_permiso')} x WHERE x.id_rol = r.id_rol AND x.id_modulo = m.id_modulo AND x.id_privilegio = p.id_privilegio)`);

  // Módulo "Leyes": las leyes del oro (24k, 22k, 18k...) con su precio unitario, y la ley elegida en cada detalle de compra (db/20_modulo_leyes.sql).
  const tLeyes = t('leyes');
  await db.query(`
    CREATE TABLE IF NOT EXISTS ${tLeyes} (
      id_ley          INT GENERATED ALWAYS AS IDENTITY,
      nombre          VARCHAR(50)   NOT NULL,
      precio_unitario NUMERIC(18,6) NULL,
      estado          VARCHAR(20)   NOT NULL DEFAULT 'ACTIVO',
      CONSTRAINT pk_leyes PRIMARY KEY (id_ley),
      CONSTRAINT ck_leyes_estado CHECK (estado IN ('ACTIVO','INACTIVO')),
      CONSTRAINT ck_leyes_precio CHECK (precio_unitario IS NULL OR precio_unitario >= 0)
    )`);
  await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS ux_leyes_nombre ON ${tLeyes} (lower(nombre))`);
  await db.query(`ALTER TABLE ${tLeyes} ENABLE ROW LEVEL SECURITY`);
  if (!leyesExistian) {
    await db.query(`INSERT INTO ${tLeyes} (nombre) VALUES ('24k'), ('22k'), ('21k'), ('18k'), ('14k'), ('10k')`);
  }
  // Precio inicial de referencia (COP por gramo, 24k ≈ 430.000 y las demás proporcionales). Solo llena las leyes que están SIN precio:
  // nunca pisa uno ya escrito. Después se actualiza con el precio del mercado desde el módulo Leyes (botón "Actualizar con el mercado").
  // Se hace una sola vez (junto con la columna de departamento de compras): si luego alguien deja una ley sin precio, no se vuelve a llenar.
  if (!estado[0].compra_departamento) {
    await db.query(`
      UPDATE ${tLeyes} SET precio_unitario = v.precio
        FROM (VALUES ('24k', 430000), ('22k', 394167), ('21k', 376250), ('18k', 322500), ('14k', 250833), ('10k', 179167)) AS v(nombre, precio)
       WHERE lower(${tLeyes}.nombre) = v.nombre AND ${tLeyes}.precio_unitario IS NULL`);
  }
  await db.query(`ALTER TABLE ${t('detalles_compra')} ADD COLUMN IF NOT EXISTS id_ley INT NULL`);
  await db.query(`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_detalles_compra_ley') THEN
        ALTER TABLE ${t('detalles_compra')} ADD CONSTRAINT fk_detalles_compra_ley FOREIGN KEY (id_ley) REFERENCES ${tLeyes}(id_ley);
      END IF;
    END $$`);
  await db.query(`CREATE INDEX IF NOT EXISTS ix_detalles_compra_ley ON ${t('detalles_compra')} (id_ley)`);
  await db.query(`INSERT INTO ${t('modulos')} (nombre, grupo, solo_ver) SELECT 'Leyes', 'Compras', FALSE WHERE NOT EXISTS (SELECT 1 FROM ${t('modulos')} WHERE nombre = 'Leyes')`);
  await db.query(`
    INSERT INTO ${t('rol_permiso')} (id_rol, id_modulo, id_privilegio)
    SELECT r.id_rol, m.id_modulo, p.id_privilegio
      FROM ${t('roles')} r CROSS JOIN ${t('modulos')} m CROSS JOIN ${t('privilegios')} p
     WHERE r.nombre = 'Administrador' AND m.nombre = 'Leyes'
       AND NOT EXISTS (SELECT 1 FROM ${t('rol_permiso')} x WHERE x.id_rol = r.id_rol AND x.id_modulo = m.id_modulo AND x.id_privilegio = p.id_privilegio)`);

  // Compras: departamento donde se hizo la compra (db/21_compras_departamento.sql). Las compras anteriores muestran el de la mina de su acopio.
  await db.query(`ALTER TABLE ${t('compras')} ADD COLUMN IF NOT EXISTS departamento VARCHAR(80) NULL`);

  // Producción: el empleado encargado de cada orden. Un empleado solo puede tener una orden EN_PROCESO a la vez (db/15_produccion_empleado.sql).
  const tOrdenes = t('ordenes_produccion');
  await db.query(`ALTER TABLE ${tOrdenes} ADD COLUMN IF NOT EXISTS id_empleado INT NULL`);
  await db.query(`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_ordenes_produccion_empleado') THEN
        ALTER TABLE ${tOrdenes} ADD CONSTRAINT fk_ordenes_produccion_empleado FOREIGN KEY (id_empleado) REFERENCES ${tEmpleados}(id_empleado);
      END IF;
    END $$`);
  await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS ux_ordenes_empleado_en_proceso ON ${tOrdenes} (id_empleado) WHERE estado = 'EN_PROCESO' AND id_empleado IS NOT NULL`);

  // Ventas: un pedido puede tener varias ventas vigentes (una por material o por partes). El índice único anterior solo permitía una.
  await db.query(`DROP INDEX IF EXISTS ${t('ux_ventas_pedido')}`);
  await db.query(`CREATE INDEX IF NOT EXISTS ix_ventas_pedido ON ${t('ventas')} (id_pedido) WHERE id_pedido IS NOT NULL AND estado <> 'ANULADA'`);

  // Módulo "Abonos": los pagos del pedido (el 90 % con que nace y el saldo del 10 %) siguen en pagos_pedido; solo se le agrega el tipo y el estado.
  const tPagos = t('pagos_pedido');
  await db.query(`
    ALTER TABLE ${tPagos}
      ADD COLUMN IF NOT EXISTS tipo_abono       VARCHAR(20)  NOT NULL DEFAULT 'SALDO',
      ADD COLUMN IF NOT EXISTS estado           VARCHAR(20)  NOT NULL DEFAULT 'VIGENTE',
      ADD COLUMN IF NOT EXISTS motivo_anulacion VARCHAR(255) NULL,
      ADD COLUMN IF NOT EXISTS fecha_anulacion  TIMESTAMP(3) NULL`);
  await db.query(`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_pagos_pedido_tipo') THEN
        ALTER TABLE ${tPagos} ADD CONSTRAINT ck_pagos_pedido_tipo CHECK (tipo_abono IN ('INICIAL','SALDO'));
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_pagos_pedido_estado') THEN
        ALTER TABLE ${tPagos} ADD CONSTRAINT ck_pagos_pedido_estado CHECK (estado IN ('VIGENTE','ANULADO'));
      END IF;
    END $$`);
  // Los pagos que ya existían: el primero de cada pedido es el abono inicial (el 90 %).
  await db.query(`
    UPDATE ${tPagos} p SET tipo_abono = 'INICIAL'
     WHERE p.id_pago = (SELECT MIN(x.id_pago) FROM ${tPagos} x WHERE x.id_pedido = p.id_pedido) AND p.tipo_abono <> 'INICIAL'`);

  // Módulo "Abonos" (grupo Ventas): el Administrador recibe todos sus privilegios; los demás roles se los da en Roles.
  await db.query(`INSERT INTO ${t('modulos')} (nombre, grupo, solo_ver) SELECT 'Abonos', 'Ventas', FALSE WHERE NOT EXISTS (SELECT 1 FROM ${t('modulos')} WHERE nombre = 'Abonos')`);
  await db.query(`
    INSERT INTO ${t('rol_permiso')} (id_rol, id_modulo, id_privilegio)
    SELECT r.id_rol, m.id_modulo, p.id_privilegio
      FROM ${t('roles')} r CROSS JOIN ${t('modulos')} m CROSS JOIN ${t('privilegios')} p
     WHERE r.nombre = 'Administrador' AND m.nombre = 'Abonos'
       AND NOT EXISTS (SELECT 1 FROM ${t('rol_permiso')} x WHERE x.id_rol = r.id_rol AND x.id_modulo = m.id_modulo AND x.id_privilegio = p.id_privilegio)`);
  // Quien ya podía registrar o editar pedidos (que antes incluía registrar pagos) conserva ese acceso en Abonos.
  await db.query(`
    INSERT INTO ${t('rol_permiso')} (id_rol, id_modulo, id_privilegio)
    SELECT rp.id_rol, ma.id_modulo, rp.id_privilegio
      FROM ${t('rol_permiso')} rp
      JOIN ${t('modulos')} mp ON mp.id_modulo = rp.id_modulo AND mp.nombre = 'Pedidos'
      CROSS JOIN ${t('modulos')} ma
     WHERE ma.nombre = 'Abonos'
       AND NOT EXISTS (SELECT 1 FROM ${t('rol_permiso')} x WHERE x.id_rol = rp.id_rol AND x.id_modulo = ma.id_modulo AND x.id_privilegio = rp.id_privilegio)`);

  await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS ux_empleados_usuario ON ${tEmpleados}(id_usuario) WHERE id_usuario IS NOT NULL`);
}

module.exports = { asegurarEsquema };
