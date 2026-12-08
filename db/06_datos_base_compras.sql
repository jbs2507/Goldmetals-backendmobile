/* ============================================================
   06. DATOS BASE PARA COMPRAS
   Cada compra entra a un acopio, y cada acopio pertenece a una mina.
   Si todavia no hay ningun acopio, deja:
     Mina principal -> Acopio principal, Acopio secundario
   Es opcional ejecutarlo: el backend hace lo mismo solo al arrancar.
   Nunca toca lo que ya exista; se puede repetir.
   ============================================================ */
INSERT INTO public.minas (nombre)
SELECT 'Mina principal'
WHERE NOT EXISTS (SELECT 1 FROM public.acopios)
ON CONFLICT (nombre) DO NOTHING;

INSERT INTO public.acopios (id_mina, nombre)
SELECT m.id_mina, a.nombre
FROM public.minas m, (VALUES ('Acopio principal'), ('Acopio secundario')) AS a(nombre)
WHERE m.nombre = 'Mina principal'
  AND NOT EXISTS (SELECT 1 FROM public.acopios)
ON CONFLICT DO NOTHING;
