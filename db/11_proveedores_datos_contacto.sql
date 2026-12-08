/* ============================================================
   11. PROVEEDORES: MISMOS DATOS QUE LOS CLIENTES
   - proveedores: pais, ciudad, direccion, telefono, correo y los
     datos del representante legal (personas juridicas).
   Todas las columnas son opcionales en la base para no afectar a
   los proveedores que ya existen; la web las pide al registrar.
   Es opcional ejecutarlo: el backend hace lo mismo solo al arrancar.
   Se puede repetir sin problema (no borra ni modifica datos).
   ============================================================ */
ALTER TABLE public.proveedores ADD COLUMN IF NOT EXISTS representante_nombre    VARCHAR(150) NULL;
ALTER TABLE public.proveedores ADD COLUMN IF NOT EXISTS representante_correo    VARCHAR(150) NULL;
ALTER TABLE public.proveedores ADD COLUMN IF NOT EXISTS representante_documento VARCHAR(30)  NULL;
ALTER TABLE public.proveedores ADD COLUMN IF NOT EXISTS pais                    VARCHAR(80)  NULL;
ALTER TABLE public.proveedores ADD COLUMN IF NOT EXISTS ciudad                  VARCHAR(80)  NULL;
ALTER TABLE public.proveedores ADD COLUMN IF NOT EXISTS direccion               VARCHAR(200) NULL;
ALTER TABLE public.proveedores ADD COLUMN IF NOT EXISTS telefono                VARCHAR(50)  NULL;
ALTER TABLE public.proveedores ADD COLUMN IF NOT EXISTS correo                  VARCHAR(150) NULL;
