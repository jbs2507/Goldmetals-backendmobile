/* ============================================================
   12. MODULO "MINAS Y ACOPIOS"
   - Registra el modulo Minas (se ve en el menu de Compras y en Roles).
   - El Administrador recibe todos sus privilegios; a los demas roles
     se los da el Administrador desde el modulo Roles.
   Las tablas minas y acopios ya existen (01_estructura.sql).
   Es opcional ejecutarlo: el backend hace lo mismo solo al arrancar.
   Se puede repetir sin problema.
   ============================================================ */
INSERT INTO public.modulos (nombre, grupo, solo_ver)
SELECT 'Minas', 'Compras', FALSE
WHERE NOT EXISTS (SELECT 1 FROM public.modulos WHERE nombre = 'Minas');

INSERT INTO public.rol_permiso (id_rol, id_modulo, id_privilegio)
SELECT r.id_rol, m.id_modulo, p.id_privilegio
FROM public.roles r CROSS JOIN public.modulos m CROSS JOIN public.privilegios p
WHERE r.nombre = 'Administrador' AND m.nombre = 'Minas'
ON CONFLICT DO NOTHING;

/* ============================================================
   La "Mina principal" de ejemplo se elimina junto con sus acopios,
   salvo que ya tenga compras, pedidos, ventas, produccion o inventario
   (en ese caso queda inactiva, como indica 10_minas_bolivar_choco.sql).
   ============================================================ */
DELETE FROM public.acopios a
USING public.minas m
WHERE m.id_mina = a.id_mina AND m.nombre = 'Mina principal'
  AND NOT EXISTS (SELECT 1 FROM public.compras x WHERE x.id_acopio = a.id_acopio)
  AND NOT EXISTS (SELECT 1 FROM public.pedidos x WHERE x.id_acopio = a.id_acopio)
  AND NOT EXISTS (SELECT 1 FROM public.ventas x WHERE x.id_acopio = a.id_acopio)
  AND NOT EXISTS (SELECT 1 FROM public.registros_produccion x WHERE x.id_acopio = a.id_acopio)
  AND NOT EXISTS (SELECT 1 FROM public.movimientos_inventario x WHERE x.id_acopio = a.id_acopio);

DELETE FROM public.minas m
WHERE m.nombre = 'Mina principal'
  AND NOT EXISTS (SELECT 1 FROM public.acopios a WHERE a.id_mina = m.id_mina)
  AND NOT EXISTS (SELECT 1 FROM public.detalles_compra x WHERE x.id_mina = m.id_mina)
  AND NOT EXISTS (SELECT 1 FROM public.registros_produccion x WHERE x.id_mina = m.id_mina)
  AND NOT EXISTS (SELECT 1 FROM public.movimientos_inventario x WHERE x.id_mina = m.id_mina);
