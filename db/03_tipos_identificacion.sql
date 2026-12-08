/* ============================================================
   M&M METALS GOLD S.A.S.
   OPCIONAL. Catalogo de tipos de documento de identificacion.

   La API ya completa este catalogo sola la primera vez que se
   usa (solo agrega los que faltan). Este script hace lo mismo
   a mano, por si prefieres cargarlo desde el SQL Editor de
   Supabase. Se puede ejecutar varias veces (no duplica nada).
   ============================================================ */

SET search_path TO public;

INSERT INTO tipos_identificacion (codigo, nombre)
SELECT v.codigo, v.nombre
FROM (VALUES
  ('NIT',        'NIT'),
  ('CC',         'Cédula de ciudadanía'),
  ('CE',         'Cédula de extranjería'),
  ('TI',         'Tarjeta de identidad'),
  ('PASAPORTE',  'Pasaporte'),
  ('PEP',        'Permiso especial de permanencia'),
  ('PPT',        'Permiso por protección temporal'),
  ('EXTRANJERO', 'Documento extranjero / Tax ID')
) AS v(codigo, nombre)
WHERE NOT EXISTS (SELECT 1 FROM tipos_identificacion x WHERE x.codigo = v.codigo);
