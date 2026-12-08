/* ============================================================
   04. EMPLEADOS CON ACCESO AL SISTEMA
   Une a un empleado con su usuario (empleados.id_usuario).
   Es opcional ejecutarlo: el backend hace lo mismo solo al arrancar.
   Se puede repetir sin problema (no borra ni modifica datos).
   ============================================================ */
ALTER TABLE public.empleados ADD COLUMN IF NOT EXISTS id_usuario INT NULL;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_empleados_usuario') THEN
    ALTER TABLE public.empleados ADD CONSTRAINT fk_empleados_usuario
      FOREIGN KEY (id_usuario) REFERENCES public.usuarios(id_usuario);
  END IF;
END $$;

-- Un usuario pertenece a un solo empleado.
CREATE UNIQUE INDEX IF NOT EXISTS ux_empleados_usuario
  ON public.empleados(id_usuario) WHERE id_usuario IS NOT NULL;
