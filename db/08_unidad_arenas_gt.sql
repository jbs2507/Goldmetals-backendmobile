/* ============================================================
   08. UNIDAD DE LAS ARENAS POLIMETALICAS: g/t
   El oro se mide solo en gramos (g) y las arenas polimetalicas en gramos por tonelada (g/t).
   Pasa a g/t los insumos polimetalicos que se hubieran guardado en kg. No cambia ninguna cantidad.
   Es opcional ejecutarlo: el backend hace lo mismo solo al arrancar.
   Se puede repetir sin problema.
   ============================================================ */
UPDATE public.insumos
   SET unidad_medida = 'g/t'
 WHERE tipo_insumo = 'POLIMETALICO' AND unidad_medida = 'kg';
