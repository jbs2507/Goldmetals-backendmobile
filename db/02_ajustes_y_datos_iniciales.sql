/* ============================================================
   M&M METALS GOLD S.A.S.
   Paso 2 de 2: ajustes de seguridad y datos iniciales.
   Se puede ejecutar varias veces (no duplica nada).

   Carga los catalogos que la API necesita para funcionar:
   roles, modulos, privilegios, datos sensibles y permisos.
   NO crea usuarios: el administrador se crea con
   `npm run crear-admin` (asi la contrasena nunca queda escrita aqui).
   ============================================================ */

SET search_path TO public;

/* ------------------------------------------------------------
   A. Unicidad sin distinguir mayusculas (la API ya lo valida,
      esto lo garantiza tambien la base ante dos peticiones a la vez)
   ------------------------------------------------------------ */
CREATE UNIQUE INDEX IF NOT EXISTS ux_usuarios_correo_lower ON usuarios (lower(btrim(correo)));
CREATE UNIQUE INDEX IF NOT EXISTS ux_roles_nombre_lower    ON roles    (lower(btrim(nombre)));

/* ------------------------------------------------------------
   B. Seguridad: en Supabase, el esquema public queda expuesto en su
      API publica. Con RLS activo y SIN politicas, esa API no puede
      leer ni escribir nada. La API de GoldMetals se conecta con el
      usuario postgres, que ignora RLS, y sigue funcionando normal.
   ------------------------------------------------------------ */
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = current_schema() LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', current_schema(), r.tablename);
  END LOOP;
END $$;

ALTER VIEW vw_stock_inventario   SET (security_invoker = true);
ALTER VIEW vw_produccion_listado SET (security_invoker = true);

/* ------------------------------------------------------------
   C. Catalogos
   ------------------------------------------------------------ */
/* Cada insercion usa WHERE NOT EXISTS (y no ON CONFLICT) para que, al repetir el script,
   los ids no salten (1, 2, 3... se mantienen). */
INSERT INTO roles (nombre, descripcion, sistema, estado)
SELECT v.nombre, v.descripcion, v.sistema, 'ACTIVO'
FROM (VALUES
  ('Administrador', 'Acceso total: puede ver y editar todo el sistema.', TRUE),
  ('Contador',      'Solo consulta: ve información general y descarga documentos.', FALSE),
  ('Abogado',       'Solo consulta: ve información general y descarga documentos.', FALSE)
) AS v(nombre, descripcion, sistema)
WHERE NOT EXISTS (SELECT 1 FROM roles x WHERE x.nombre = v.nombre);

INSERT INTO modulos (nombre, grupo, solo_ver)
SELECT v.nombre, v.grupo, v.solo_ver
FROM (VALUES
  ('Dashboard',   'Principal',     TRUE),
  ('Roles',       'Configuracion', FALSE),
  ('Usuarios',    'Configuracion', FALSE),
  ('Insumos',     'Compras',       FALSE),
  ('Proveedores', 'Compras',       FALSE),
  ('Minas',       'Compras',       FALSE),
  ('Compras',     'Compras',       FALSE),
  ('Empleados',   'Produccion',    FALSE),
  ('Produccion',  'Produccion',    FALSE),
  ('Clientes',    'Ventas',        FALSE),
  ('Pedidos',     'Ventas',        FALSE),
  ('Abonos',      'Ventas',        FALSE),
  ('Ventas',      'Ventas',        FALSE)
) AS v(nombre, grupo, solo_ver)
WHERE NOT EXISTS (SELECT 1 FROM modulos x WHERE x.nombre = v.nombre);

INSERT INTO privilegios (nombre)
SELECT v.nombre
FROM (VALUES ('VER'), ('CREAR'), ('EDITAR'), ('ELIMINAR'), ('DESCARGAR')) AS v(nombre)
WHERE NOT EXISTS (SELECT 1 FROM privilegios x WHERE x.nombre = v.nombre);

INSERT INTO datos_sensibles (nombre, descripcion)
SELECT v.nombre, v.descripcion
FROM (VALUES
  ('PRECIOS',      'Precios, totales, pagos, saldos y regalías'),
  ('CANTIDADES',   'Pesos, stock, cantidades y leyes'),
  ('ESTADISTICAS', 'KPIs, gráficas y resúmenes del Dashboard y de los módulos')
) AS v(nombre, descripcion)
WHERE NOT EXISTS (SELECT 1 FROM datos_sensibles x WHERE x.nombre = v.nombre);

/* Administrador: todo (el Dashboard solo tiene VER). */
INSERT INTO rol_permiso (id_rol, id_modulo, id_privilegio)
SELECT r.id_rol, m.id_modulo, p.id_privilegio
FROM roles r CROSS JOIN modulos m CROSS JOIN privilegios p
WHERE r.nombre = 'Administrador' AND (NOT m.solo_ver OR p.nombre = 'VER')
ON CONFLICT DO NOTHING;

/* Contador y Abogado: VER en los modulos operativos y DESCARGAR (menos en el Dashboard). */
INSERT INTO rol_permiso (id_rol, id_modulo, id_privilegio)
SELECT r.id_rol, m.id_modulo, p.id_privilegio
FROM roles r CROSS JOIN modulos m CROSS JOIN privilegios p
WHERE r.nombre IN ('Contador', 'Abogado')
  AND m.grupo <> 'Configuracion'
  AND (p.nombre = 'VER' OR (p.nombre = 'DESCARGAR' AND NOT m.solo_ver))
ON CONFLICT DO NOTHING;

/* El Administrador ve todos los datos sensibles. */
INSERT INTO rol_dato_sensible (id_rol, id_dato_sensible)
SELECT r.id_rol, d.id_dato_sensible
FROM roles r CROSS JOIN datos_sensibles d
WHERE r.nombre = 'Administrador'
ON CONFLICT DO NOTHING;
