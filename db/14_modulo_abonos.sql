/* ============================================================
   14. MODULO "ABONOS"
   Los pagos del pedido (el 90 % con que nace y el saldo del 10 %) siguen en la tabla pagos_pedido:
   solo se le agrega el tipo (INICIAL / SALDO) y el estado (VIGENTE / ANULADO) para poder anular un abono.
   - Registra el modulo Abonos (grupo Ventas) para el Administrador y para quien ya tenia permisos en Pedidos.
   Es opcional ejecutarlo: el backend hace lo mismo solo al arrancar. Se puede repetir sin problema.
   ============================================================ */
ALTER TABLE public.pagos_pedido
  ADD COLUMN IF NOT EXISTS tipo_abono       VARCHAR(20)  NOT NULL DEFAULT 'SALDO',
  ADD COLUMN IF NOT EXISTS estado           VARCHAR(20)  NOT NULL DEFAULT 'VIGENTE',
  ADD COLUMN IF NOT EXISTS motivo_anulacion VARCHAR(255) NULL,
  ADD COLUMN IF NOT EXISTS fecha_anulacion  TIMESTAMP(3) NULL;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_pagos_pedido_tipo') THEN
    ALTER TABLE public.pagos_pedido ADD CONSTRAINT ck_pagos_pedido_tipo CHECK (tipo_abono IN ('INICIAL','SALDO'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_pagos_pedido_estado') THEN
    ALTER TABLE public.pagos_pedido ADD CONSTRAINT ck_pagos_pedido_estado CHECK (estado IN ('VIGENTE','ANULADO'));
  END IF;
END $$;

/* El primer pago de cada pedido es el abono inicial (el 90 %) */
UPDATE public.pagos_pedido p SET tipo_abono = 'INICIAL'
 WHERE p.id_pago = (SELECT MIN(x.id_pago) FROM public.pagos_pedido x WHERE x.id_pedido = p.id_pedido)
   AND p.tipo_abono <> 'INICIAL';

/* Modulo y permisos */
INSERT INTO public.modulos (nombre, grupo, solo_ver)
SELECT 'Abonos', 'Ventas', FALSE
WHERE NOT EXISTS (SELECT 1 FROM public.modulos WHERE nombre = 'Abonos');

INSERT INTO public.rol_permiso (id_rol, id_modulo, id_privilegio)
SELECT r.id_rol, m.id_modulo, p.id_privilegio
FROM public.roles r CROSS JOIN public.modulos m CROSS JOIN public.privilegios p
WHERE r.nombre = 'Administrador' AND m.nombre = 'Abonos'
  AND NOT EXISTS (SELECT 1 FROM public.rol_permiso x WHERE x.id_rol = r.id_rol AND x.id_modulo = m.id_modulo AND x.id_privilegio = p.id_privilegio);

INSERT INTO public.rol_permiso (id_rol, id_modulo, id_privilegio)
SELECT rp.id_rol, ma.id_modulo, rp.id_privilegio
FROM public.rol_permiso rp
JOIN public.modulos mp ON mp.id_modulo = rp.id_modulo AND mp.nombre = 'Pedidos'
CROSS JOIN public.modulos ma
WHERE ma.nombre = 'Abonos'
  AND NOT EXISTS (SELECT 1 FROM public.rol_permiso x WHERE x.id_rol = rp.id_rol AND x.id_modulo = ma.id_modulo AND x.id_privilegio = rp.id_privilegio);
