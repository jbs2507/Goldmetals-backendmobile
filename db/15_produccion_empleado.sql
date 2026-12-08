/* ============================================================
   15. PRODUCCION: EMPLEADO ENCARGADO
   Al pasar una orden de PENDIENTE a EN_PROCESO se elige el empleado encargado. Un empleado solo puede estar a cargo de una
   produccion en proceso a la vez; vuelve a estar disponible cuando la orden se finaliza o se anula.
   Es opcional ejecutarlo: el backend hace lo mismo solo al arrancar. Se puede repetir sin problema.
   ============================================================ */
ALTER TABLE public.ordenes_produccion ADD COLUMN IF NOT EXISTS id_empleado INT NULL;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_ordenes_produccion_empleado') THEN
    ALTER TABLE public.ordenes_produccion ADD CONSTRAINT fk_ordenes_produccion_empleado
      FOREIGN KEY (id_empleado) REFERENCES public.empleados(id_empleado);
  END IF;
END $$;

/* Garantia en la base: un empleado no puede tener dos ordenes EN_PROCESO al mismo tiempo */
CREATE UNIQUE INDEX IF NOT EXISTS ux_ordenes_empleado_en_proceso
  ON public.ordenes_produccion (id_empleado) WHERE estado = 'EN_PROCESO' AND id_empleado IS NOT NULL;
