/* ============================================================
   07. UNIDAD DE LOS MATERIALES POLIMETALICOS
   El inventario de materiales polimetalicos se mide en kilogramos.
   La base solo aceptaba g/t; ahora acepta kg (y deja g/t).
   Es opcional ejecutarlo: el backend hace lo mismo solo al arrancar.
   Se puede repetir sin problema (no modifica datos).
   ============================================================ */
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_insumos_unidad' AND pg_get_constraintdef(oid) NOT LIKE '%kg%') THEN
    ALTER TABLE public.insumos DROP CONSTRAINT ck_insumos_unidad;
    ALTER TABLE public.insumos ADD CONSTRAINT ck_insumos_unidad CHECK (
      (tipo_insumo = 'ORO' AND unidad_medida = 'g')
      OR (tipo_insumo = 'POLIMETALICO' AND unidad_medida IN ('kg', 'g/t'))
    );
  END IF;
END $$;
