/* ============================================================
   20. MODULO "LEYES"
   - Tabla leyes: las leyes del oro (24k, 22k, 18k...) con su precio
     unitario (por gramo, en COP). Se cargan las leyes de siempre SIN
     precio: el precio se asigna en el modulo Leyes.
   - detalles_compra.id_ley: la ley elegida en el detalle de la compra.
   - Registra el modulo Leyes (menu de Compras y Roles); el
     Administrador recibe todos sus privilegios y a los demas roles se
     los da el Administrador desde el modulo Roles.
   Es opcional ejecutarlo: el backend hace lo mismo solo al arrancar.
   Se puede repetir sin problema.
   ============================================================ */
CREATE TABLE IF NOT EXISTS public.leyes (
    id_ley          INT GENERATED ALWAYS AS IDENTITY,
    nombre          VARCHAR(50)   NOT NULL,
    precio_unitario NUMERIC(18,6) NULL,
    estado          VARCHAR(20)   NOT NULL DEFAULT 'ACTIVO',

    CONSTRAINT pk_leyes PRIMARY KEY (id_ley),
    CONSTRAINT ck_leyes_estado CHECK (estado IN ('ACTIVO','INACTIVO')),
    CONSTRAINT ck_leyes_precio CHECK (precio_unitario IS NULL OR precio_unitario >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_leyes_nombre ON public.leyes (lower(nombre));
ALTER TABLE public.leyes ENABLE ROW LEVEL SECURITY;

INSERT INTO public.leyes (nombre)
SELECT v.nombre FROM (VALUES ('24k'), ('22k'), ('21k'), ('18k'), ('14k'), ('10k')) AS v(nombre)
WHERE NOT EXISTS (SELECT 1 FROM public.leyes);

-- Precio inicial de referencia (COP por gramo; 24k ~ 430.000, las demas proporcionales). Solo llena las que estan sin precio.
UPDATE public.leyes SET precio_unitario = v.precio
  FROM (VALUES ('24k', 430000), ('22k', 394167), ('21k', 376250), ('18k', 322500), ('14k', 250833), ('10k', 179167)) AS v(nombre, precio)
 WHERE lower(public.leyes.nombre) = v.nombre AND public.leyes.precio_unitario IS NULL;

ALTER TABLE public.detalles_compra ADD COLUMN IF NOT EXISTS id_ley INT NULL;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_detalles_compra_ley') THEN
    ALTER TABLE public.detalles_compra ADD CONSTRAINT fk_detalles_compra_ley FOREIGN KEY (id_ley) REFERENCES public.leyes(id_ley);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS ix_detalles_compra_ley ON public.detalles_compra (id_ley);

INSERT INTO public.modulos (nombre, grupo, solo_ver)
SELECT 'Leyes', 'Compras', FALSE
WHERE NOT EXISTS (SELECT 1 FROM public.modulos WHERE nombre = 'Leyes');

INSERT INTO public.rol_permiso (id_rol, id_modulo, id_privilegio)
SELECT r.id_rol, m.id_modulo, p.id_privilegio
FROM public.roles r CROSS JOIN public.modulos m CROSS JOIN public.privilegios p
WHERE r.nombre = 'Administrador' AND m.nombre = 'Leyes'
ON CONFLICT DO NOTHING;
